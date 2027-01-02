import { createRoot } from "react-dom/client";
import { useState } from "react";
import Orb, { reactTo, type Phase } from "../Orb";
import { speak, stopVoice, useVoice } from "../voice";
import "./orb-stage.css";
const options: [Phase, string][] = [
  ["idle", "待机"],
  ["think", "思考"],
  ["cheer", "完成"],
  ["sleep", "休眠"],
];
function Stage() {
  const [phase, set] = useState<Phase>("idle");
  const [light, toggle] = useState(false);
  const voice = useVoice();
  return (
    <main className={light ? "light" : ""}>
      <header>
        <b>
          CYBERRANGE <i>/</i> WAGNER
        </b>
        <button onClick={() => toggle(!light)}>
          {light ? "☾ 深色" : "☼ 浅色"}
        </button>
      </header>
      <section>
        <button
          className="art"
          aria-label="点亮球体"
          onClick={() => reactTo("pulse")}
        >
          <Orb phase={phase} />
        </button>
        <div className="panel">
          <small>01　/　互动几何</small>
          <h1>Wagner</h1>
          <p>
            {voice.text ||
              voice.error ||
              "移动鼠标改变球体朝向，点击球体触发脉冲。"}
          </p>
          <div className="options">
            {options.map(([key, name]) => (
              <button
                key={key}
                aria-pressed={!voice.text && phase === key}
                onClick={() => {
                  stopVoice();
                  set(key);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <button className="voice" onClick={() => speak()}>
            {voice.text ? "■　停止播放" : "▷　试听语音联动"}
          </button>
        </div>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Stage />);
