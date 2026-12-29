import { memo } from "react";
import {
  Globe2,
  KeyRound,
  Cpu,
  ArrowUpRight,
  Boxes,
  ScrollText,
} from "lucide-react";

// Project a wireframe terrain onto the right of the feature banner.
function Terrain() {
  const point = (i: number, j: number) => {
    const x = i / 72,
      y = j / 34;
    const peak = (a: number, b: number, w: number, h: number) =>
      Math.exp(-(((x - a) / w) ** 2 + ((y - b) / h) ** 2));
    const z =
      132 * peak(0.65, 0.38, 0.16, 0.29) +
      73 * peak(0.95, 0.2, 0.22, 0.25) +
      62 * peak(0.41, 0.66, 0.19, 0.3) +
      20 * Math.sin(10 * x + 5 * y) * Math.sin(y * 3);
    return [
      Math.round(560 * x - 105 * y + 38),
      Math.round(148 + 113 * y - 39 * x - z),
    ].join(",");
  };
  return (
    <svg
      className="terrain"
      aria-hidden="true"
      viewBox="0 -10 535 240"
      preserveAspectRatio="xMidYMin slice"
    >
      <defs>
        <linearGradient
          id="ridgeline"
          gradientUnits="userSpaceOnUse"
          x1="80"
          x2="535"
        >
          <stop stopColor="#41f0ad" />
          <stop offset=".35" stopColor="#36e0d4" />
          <stop offset=".67" stopColor="#68afff" />
          <stop offset="1" stopColor="#b298ff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#ridgeline)" strokeWidth=".85">
        {Array.from({ length: 73 }, (_, i) => (
          <polyline
            key={i}
            opacity=".37"
            points={Array.from({ length: 35 }, (_, j) => point(i, j)).join(" ")}
          />
        ))}
        {Array.from({ length: 35 }, (_, j) => (
          <polyline
            key={j}
            opacity={0.95 - j * 0.019}
            points={Array.from({ length: 73 }, (_, i) => point(i, j)).join(" ")}
          />
        ))}
      </g>
      {[
        [220, 62, 9],
        [293, 100, 6],
        [421, 52, 11],
        [398, 181, 7],
        [172, 177, 8],
      ].map(([x, y, r], i) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${r / 8})`}
          fill={i % 2 ? "#64f2d2" : "#ad9aff"}
          d="M0 -8 Q1 -1 8 0 Q1 1 0 8 Q-1 1 -8 0 Q-1 -1 0 -8"
        />
      ))}
      {[
        [362, 31],
        [195, 126],
        [479, 74],
      ].map(([x, y]) => (
        <g key={x} transform={"translate(" + x + " " + y + ")"}>
          <circle r="10" fill="currentColor" opacity=".14" />
          <circle r="3" fill="#d5fff2" />
          <path
            d="M0 0V-60"
            stroke="currentColor"
            opacity=".65"
            strokeDasharray="2 4"
          />
        </g>
      ))}
    </svg>
  );
}
export const art = <Terrain />;

// Pair motifs with the event ID so filtering never changes the cover.
const palettes = [
  "mint",
  "iris",
  "violet",
  "apricot",
  "orchid",
  "lagoon",
  "rose",
  "iris",
  "apricot",
  "mint",
  "violet",
  "lagoon",
];
function line(shape: number, i: number) {
  const t = i / 39;
  switch (shape) {
    case 0:
      return (
        <rect
          x="190"
          y="-13"
          width="134"
          height="134"
          rx="24"
          transform={"rotate(" + i * 2 + " 257 54)"}
        />
      );
    case 1:
      return (
        <ellipse
          cx={235 + i * 1.8}
          cy="54"
          rx="95"
          ry={26 + i * 1.3}
          transform={"rotate(" + (i * 2 - 32) + " 260 54)"}
        />
      );
    case 2:
      return (
        <path
          d={
            "M" +
            (72 + i * 4) +
            " 128 Q 160 " +
            (-180 + i * 6) +
            " 385 " +
            (94 - i * 3)
          }
        />
      );
    case 3:
      return (
        <path
          d={
            "M106 " +
            (117 - i * 1.2) +
            " C198 " +
            (136 - 5 * i) +
            " 224 " +
            (70 + 3 * i) +
            " 378 " +
            (-66 + 3 * i)
          }
        />
      );
    case 4:
      return (
        <ellipse
          cx="256"
          cy="54"
          rx="104"
          ry="40"
          transform={"rotate(" + t * 178 + " 256 54)"}
        />
      );
    case 5:
      return (
        <rect
          width={86 + i * 2}
          height={86 + i * 2}
          x={213 - i}
          y={11 - i}
          rx="8"
          transform={"rotate(" + (i * 1.22 + 5) + " 256 54)"}
        />
      );
    case 6:
      return (
        <circle
          cx={187 + i * 3.3}
          cy={53 + Math.cos(t * 5) * 22}
          r={37 + Math.sin(t * 3.14) * 18}
        />
      );
    case 7:
      return (
        <path
          d={
            "M" +
            (116 + i * 2) +
            " -16 C" +
            (115 + i * 4) +
            " 54 " +
            (320 + i * 2) +
            " 30 " +
            (245 + i * 3) +
            " 132"
          }
        />
      );
    case 8:
      return (
        <ellipse
          cx={253 + Math.sin(t * 6) * 27}
          cy={50 + Math.cos(t * 6) * 30}
          rx="78"
          ry="55"
          transform={"rotate(" + t * 90 + " 253 50)"}
        />
      );
    case 9:
      return (
        <path
          d={
            "M160 " +
            (154 - i * 3) +
            " L252 " +
            (73 - i * 3) +
            " L332 " +
            (139 - i * 3) +
            " l90 -90"
          }
          strokeLinejoin="round"
        />
      );
    case 10:
      return (
        <ellipse
          cx={252 + i * 0.8}
          cy="60"
          rx="103"
          ry={8 + i * 1.85}
          transform={"rotate(-25 252 60)"}
        />
      );
    default:
      return (
        <path
          d={
            "M119 " +
            (4 + i * 3) +
            " C190 " +
            (-172 + i * 6) +
            " 285 " +
            (260 - i * 6) +
            " 394 " +
            (10 + i * 2)
          }
        />
      );
  }
}
export const Cover = memo(function Cover({ id }: { id: number }) {
  const index = (id - 1) % palettes.length;
  return (
    <div aria-hidden="true" className={"cover " + palettes[index]}>
      <span>
        CTF <b>/ {String(id).padStart(2, "0")}</b>
      </span>
      <svg
        viewBox="0 0 360 108"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        stroke="currentColor"
        strokeWidth=".95"
      >
        {Array.from({ length: 40 }, (_, i) => (
          <g key={i}>{line(index, i)}</g>
        ))}
      </svg>
    </div>
  );
});
const nodes = [
  ["Web", Globe2, "blue"],
  ["Crypto", KeyRound, "violet"],
  ["Reverse", Cpu, "amber"],
] as const;
type ShortcutProps = {
  categories?: string[];
  choose: (name: string) => void;
};
export function PracticeShortcuts({ categories, choose }: ShortcutProps) {
  return (
    <>
      {nodes.map(([demo, DefaultIcon, color], i) => {
        const name = categories ? categories[i] : demo;
        if (!name) return null;
        const Icon = /misc/i.test(name)
          ? Boxes
          : /日志|分析|响应/.test(name)
            ? ScrollText
            : DefaultIcon;
        return (
          <button
            key={name}
            title={name}
            type="button"
            className={"orbitNode " + color}
            onClick={() => choose(name)}
            aria-label={"浏览 " + name + " 题目"}
          >
            <span>
              <Icon />
            </span>
            <span className="nodeName">{name}</span>
            <ArrowUpRight />
          </button>
        );
      })}
    </>
  );
}
export function Orbit({
  choose,
  categories,
  crystal = "/crystal.png",
}: ShortcutProps & { crystal?: string }) {
  return (
    <div className="crystal">
      <svg
        viewBox="0 0 680 338"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="orbits"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1">
          <ellipse
            cx="340"
            cy="169"
            rx="294"
            ry="96"
            transform="rotate(-12 340 169)"
            strokeDasharray="4 5"
          />
          <ellipse
            cx="340"
            cy="169"
            rx="268"
            ry="104"
            transform="rotate(14 340 169)"
            opacity=".65"
          />
          <ellipse
            cx="340"
            cy="169"
            rx="214"
            ry="85"
            transform="rotate(-12 340 169)"
            opacity=".6"
          />
        </g>
        {[
          [65, 136],
          [159, 279],
          [534, 77],
          [605, 210],
        ].map(([x, y], i) => (
          <g
            transform={"translate(" + x + " " + y + ")"}
            key={x}
            fill={
              ["var(--blue)", "var(--purple)", "var(--accent)", "var(--warn)"][
                i
              ]
            }
          >
            <circle r="8" opacity=".11" />
            <circle r="3" />
          </g>
        ))}
        {[
          [179, 48],
          [452, 299],
          [631, 109],
          [18, 230],
        ].map(([x, y]) => (
          <path
            key={x}
            transform={"translate(" + x + " " + y + ")"}
            d="M0 -6V6 M-6 0H6"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        ))}
      </svg>
      <img src={crystal} alt="" />
      <PracticeShortcuts categories={categories} choose={choose} />
    </div>
  );
}
