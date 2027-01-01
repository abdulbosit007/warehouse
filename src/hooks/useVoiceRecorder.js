import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_SECONDS = 60;

// First one the browser can record; iPhones make mp4. undefined = can't record
// (an old browser, or a page that isn't HTTPS or localhost).
const MIME =
  typeof MediaRecorder !== "undefined" && navigator.mediaDevices?.getUserMedia
    ? ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m))
    : undefined;

const QUIET = 0.015; // the loudest moment of a muted or dead microphone stays under this (full volume = 1)

/** Measures how loud a recording gets. result() = was there any sound in it? */
function listen(stream) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 8192; // about 0.17 s, so a look every 0.1 s misses nothing
  context.createMediaStreamSource(stream).connect(analyser);
  const wave = new Float32Array(analyser.fftSize);
  const began = Date.now();
  let loudest = 0;
  let worked = false;
  const timer = setInterval(() => {
    worked ||= context.state === "running"; // if the browser doesn't let it run, the sound counts as heard
    analyser.getFloatTimeDomainData(wave);
    for (const v of wave) loudest = Math.max(loudest, Math.abs(v));
  }, 100);
  return () => {
    clearInterval(timer);
    context.close();
    return Date.now() - began > 400 && (!worked || loudest > QUIET);
  };
}

/**
 * Records the microphone, one minute at most.
 * onDone(blob, mime, heard) gets the recording after stop(); cancel() throws it away.
 * heard = false: pressed twice by mistake or a silent microphone. Not worth sending: the
 * AI makes up a question from silence.
 * start() rejects when the microphone is not allowed or missing.
 */
export default function useVoiceRecorder(onDone) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const current = useRef(null); // { recorder } while recording, {} while the browser asks for permission
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const cancel = useCallback(() => {
    const session = current.current;
    current.current = null; // onstop sees it is not the current one and drops the sound
    if (session?.recorder?.state === "recording") session.recorder.stop();
    setRecording(false);
  }, []);

  const stop = useCallback(() => {
    const recorder = current.current?.recorder;
    if (recorder?.state === "recording") recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (current.current) return;
    const session = (current.current = {});
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.current !== session) {
        stream.getTracks().forEach((track) => track.stop()); // cancelled while the browser was asking
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: MIME, audioBitsPerSecond: 32_000 });
      const parts = [];
      const wasHeard = listen(stream);
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        const heard = wasHeard();
        stream.getTracks().forEach((track) => track.stop()); // the browser's "recording" sign goes off
        if (current.current !== session) return;
        current.current = null;
        setRecording(false);
        const mime = MIME.split(";")[0];
        done.current(new Blob(parts, { type: mime }), mime, heard);
      };
      recorder.start();
      session.recorder = recorder;
      setSeconds(0);
      setRecording(true);
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop());
      if (current.current !== session) return;
      current.current = null;
      throw e;
    }
  }, []);

  useEffect(() => {
    if (!recording) return undefined;
    const began = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - began) / 1000);
      setSeconds(Math.min(passed, MAX_SECONDS));
      if (passed >= MAX_SECONDS) stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recording, stop]);

  useEffect(() => cancel, [cancel]); // leaving the page lets go of the microphone

  return { supported: !!MIME, recording, seconds, start, stop, cancel };
}
