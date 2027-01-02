import { useSyncExternalStore } from "react";
import levels from "./greeting.json";

type Playback = { text: string; error: string };
let state: Playback = { text: "", error: "" };
let audio: HTMLAudioElement | undefined;
let utterance: SpeechSynthesisUtterance | undefined;
let started = 0,
  boundary = 0,
  timer = 0;
const listeners = new Set<() => void>();
function change(text = "", error = "") {
  state = { text, error };
  listeners.forEach((f) => f());
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export const useVoice = () => useSyncExternalStore(subscribe, () => state);
export const hello = "你好，我是瓦格纳。今天，想一起学点什么呢？";
export function stopVoice(error = "") {
  window.clearTimeout(timer);
  if (audio) {
    audio.onended = audio.onerror = null;
    audio.pause();
    audio = undefined;
  }
  if (utterance) {
    utterance.onend =
      utterance.onerror =
      utterance.onstart =
      utterance.onboundary =
        null;
    utterance = undefined;
    window.speechSynthesis.cancel();
  }
  change("", error);
}
export function voiceLevel(t: number) {
  if (audio)
    return audio.paused ? 0 : (levels[Math.floor(audio.currentTime * 25)] ?? 0);
  if (!utterance || !started) return 0;
  const elapsed = t - (boundary || started);
  return Math.min(
    1,
    Math.max(
      0,
      0.46 +
        0.45 * Math.sin(elapsed * 0.033) +
        0.23 * Math.sin(elapsed * 0.052),
    ),
  );
}
export function speak(text = hello) {
  const same = state.text === text;
  stopVoice();
  if (same || !text) return;
  if (text === hello) {
    const clip = new Audio("/wagner-hello.wav");
    audio = clip;
    change(text);
    clip.onended = () => stopVoice();
    clip.onerror = () => stopVoice("问候音频加载失败");
    clip.play().catch(() => {
      if (audio === clip) stopVoice("请点击后再播放");
    });
    return;
  }
  const synth = window.speechSynthesis;
  const voice = synth
    ?.getVoices()
    .find((v) => v.localService && /^zh[-_](CN|Hans)/i.test(v.lang));
  if (!voice) {
    change("", "缺少本机普通话语音，请安装中文语音包后重试");
    return;
  }
  const words = text
    .replace(/[\x60*_#|~$>]/g, " ")
    .replace(/https?:\/\/\S+/g, "")
    .trim();
  if (!words) return;
  const u = new SpeechSynthesisUtterance(words);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 1.05;
  utterance = u;
  started = boundary = 0;
  u.onstart = () => {
    window.clearTimeout(timer);
    started = performance.now();
  };
  u.onboundary = () => {
    boundary = performance.now();
  };
  u.onerror = () => stopVoice("本机语音暂不可用");
  u.onend = () => stopVoice();
  change(text);
  timer = window.setTimeout(() => stopVoice("语音引擎未响应，请重试"), 6000);
  synth.speak(u);
}
