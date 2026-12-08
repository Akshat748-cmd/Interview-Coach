import { useCallback, useEffect, useRef, useState } from "react";

/* Browser speech recognition (Chrome / Edge). Gives a live transcript while recording,
   which the backend uses until a server-side STT provider is wired in. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRec = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = (typeof window !== "undefined" ? window : {}) as any;
const SpeechRecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;

export const MAX_SECONDS = 120;

export function useRecorder(lang = "en-IN") {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recRef = useRef<SpeechRec>(null);
  const timerRef = useRef<number | null>(null);
  const finalRef = useRef("");

  const stop = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    mediaRef.current?.state === "recording" && mediaRef.current.stop();
    try {
      recRef.current?.stop();
    } catch {
      /* already stopped */
    }
    setRecording(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setAudio(null);
    setTranscript("");
    finalRef.current = "";
    chunksRef.current = [];
    setSeconds(0);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Microphone access denied. Allow the mic, or type your answer below.");
      return;
    }

    const media = new MediaRecorder(stream);
    media.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
    media.onstop = () => {
      setAudio(new Blob(chunksRef.current, { type: media.mimeType || "audio/webm" }));
      stream.getTracks().forEach((t) => t.stop());
    };
    media.start();
    mediaRef.current = media;

    if (SpeechRecognitionCtor) {
      const rec: SpeechRec = new SpeechRecognitionCtor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rec.onresult = (e: any) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalRef.current += r[0].transcript + " ";
          else interim += r[0].transcript;
        }
        setTranscript((finalRef.current + interim).trim());
      };
      rec.onerror = () => {
        /* keep recording audio even if live captions fail */
      };
      try {
        rec.start();
        recRef.current = rec;
      } catch {
        /* ignore */
      }
    }

    setRecording(true);
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
  }, [lang, stop]);

  const reset = useCallback(() => {
    stop();
    setAudio(null);
    setTranscript("");
    setSeconds(0);
    setError(null);
  }, [stop]);

  useEffect(() => stop, [stop]);

  return {
    recording,
    seconds,
    audio,
    transcript,
    setTranscript,
    error,
    start,
    stop,
    reset,
    liveCaptions: Boolean(SpeechRecognitionCtor),
  };
}
