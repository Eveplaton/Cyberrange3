import { base32, base64, hex } from "@scure/base";
import { md5 } from "js-md5";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const morse =
  ".- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --.. ----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.".split(
    " ",
  );
function invalid(): never {
  throw Error("输入格式不正确，请参考下方说明");
}
const bytes = (s: string) => new TextEncoder().encode(s);
const utf = (a: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true }).decode(a);
async function transform(
  t: string,
  s: string,
  rev: boolean,
  k: string,
  file?: File,
) {
  if (s.length > 1000000) throw Error("单步文本上限 100 万字符");
  if (["Base64", "Base32", "Hex"].includes(t)) {
    const codec = t === "Base32" ? base32 : t === "Hex" ? hex : base64;
    if (!rev) return codec.encode(bytes(s));
    let raw = s.replace(/\s/g, "");
    if (t === "Base32") raw = raw.toUpperCase();
    if (t !== "Hex") {
      const n = t === "Base32" ? 8 : 4;
      raw = raw.padEnd(Math.ceil(raw.length / n) * n, "=");
    }
    return utf(codec.decode(raw));
  }
  if (t === "URL") return rev ? decodeURIComponent(s) : encodeURIComponent(s);
  if (t === "Unicode")
    return rev
      ? s.replace(/\\u([0-9a-f]{4})/gi, (_, v) =>
          String.fromCharCode(parseInt(v, 16)),
        )
      : s
          .split("")
          .map((x) => "\\u" + x.charCodeAt(0).toString(16).padStart(4, "0"))
          .join("");
  if (t === "ASCII" || t === "二进制") {
    const radix = t === "ASCII" ? 10 : 2;
    if (!rev) {
      if (radix === 10 && /[^\x00-\x7F]/.test(s)) invalid();
      return Array.from(bytes(s), (x) =>
        x.toString(radix).padStart(radix === 2 ? 8 : 1, "0"),
      ).join(" ");
    }
    return utf(
      Uint8Array.from(
        s
          .trim()
          .split(/\s+/)
          .map((v) => {
            if (
              !(radix === 2 ? /^[01]{8}$/ : /^\d{1,3}$/).test(v) ||
              parseInt(v, radix) > (radix === 2 ? 255 : 127)
            )
              invalid();
            return parseInt(v, radix);
          }),
      ),
    );
  }
  if (t === "HTML 实体")
    return rev
      ? s.replace(
          /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
          (_, v: string) =>
            v.startsWith("#")
              ? String.fromCodePoint(
                  v[1].toLowerCase() === "x"
                    ? parseInt(v.slice(2), 16)
                    : Number(v.slice(1)),
                )
              : (
                  {
                    amp: "&",
                    lt: "<",
                    gt: ">",
                    quot: '"',
                    apos: "'",
                  } as Record<string, string>
                )[v.toLowerCase()],
        )
      : s.replace(/[<>&"']/g, (v) => "&#" + v.charCodeAt(0) + ";");
  if (t === "摩斯电码")
    return rev
      ? s
          .trim()
          .split(/\s+/)
          .map((x) =>
            x === "/" ? " " : alphabet[morse.indexOf(x)] || invalid(),
          )
          .join("")
      : Array.from(s.toUpperCase(), (x) =>
          x === " " ? "/" : morse[alphabet.indexOf(x)] || invalid(),
        ).join(" ");
  if (["凯撒密码", "维吉尼亚密码", "Atbash", "ROT13"].includes(t)) {
    if (t === "维吉尼亚密码" && !/^[a-z]+$/i.test(k))
      throw Error("请输入已知的英文字母密钥");
    if (t === "凯撒密码" && !/^-?\d{1,6}$/.test(k))
      throw Error("请输入已知的整数偏移量");
    let i = 0;
    const key = k.toUpperCase();
    return s.replace(/[a-z]/gi, (v) => {
      const b = v < "a" ? 65 : 97,
        x = v.charCodeAt(0) - b;
      const step =
        t === "ROT13"
          ? 13
          : t === "凯撒密码"
            ? Number(k)
            : key.charCodeAt(i++ % key.length) - 65;
      return String.fromCharCode(
        b +
          (t === "Atbash"
            ? 25 - x
            : (x + (((rev ? -1 : 1) * step) % 26) + 26) % 26),
      );
    });
  }
  if (t === "栅栏密码") {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 2 || n > 100) throw Error("栏数为 2–100");
    const chars = Array.from(s),
      rows = Array.from({ length: n }, () => [] as number[]);
    chars.forEach((_, i) =>
      rows[n - 1 - Math.abs((i % (2 * n - 2)) - n + 1)].push(i),
    );
    const out: string[] = [];
    rows.flat().forEach((j, i) => {
      out[rev ? j : i] = chars[rev ? i : j];
    });
    return out.join("");
  }
  if (t === "进制转换") {
    if (s.length > 4096) invalid();
    const n = BigInt(s.trim());
    return [2, 8, 10, 16]
      .map((b) => b + " 进制    " + n.toString(b))
      .join("\n");
  }
  if (t === "JSON") return JSON.stringify(JSON.parse(s), null, rev ? 0 : 2);
  if (t === "JWT 查看") {
    const a = s.split(".");
    if (a.length !== 3) invalid();
    return JSON.stringify(
      a.slice(0, 2).map((x) =>
        JSON.parse(
          utf(
            base64.decode(
              x
                .replace(/-/g, "+")
                .replace(/_/g, "/")
                .padEnd(Math.ceil(x.length / 4) * 4, "="),
            ),
          ),
        ),
      ),
      null,
      2,
    );
  }
  if (t === "时间戳")
    return rev
      ? new Date(Number(s) * 1000).toISOString()
      : String(Math.floor(new Date(s).getTime() / 1000)) === "NaN"
        ? invalid()
        : String(Math.floor(new Date(s).getTime() / 1000));
  if (t === "文本反转") return Array.from(s).reverse().join("");
  if (t === "按行去重") return [...new Set(s.split(/\r?\n/))].join("\n");
  if (t === "字符统计")
    return (
      "字符 " +
      Array.from(s).length +
      " · UTF-8 字节 " +
      bytes(s).length +
      " · 行数 " +
      s.split("\n").length
    );
  if (t === "UUID") return crypto.randomUUID();
  if (t === "正则匹配")
    return (s.match(new RegExp(k, "gu")) || []).join("\n") || "无匹配";
  if (t === "文本对比") {
    const a = s.split("\n"),
      b = k.split("\n");
    return (
      Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
        a[i] === b[i]
          ? ""
          : i + 1 + "   − " + (a[i] ?? "") + "   + " + (b[i] ?? ""),
      )
        .filter(Boolean)
        .join("\n") || "内容一致"
    );
  }
  if (t === "摘要比较")
    return s.trim().toLowerCase() === k.trim().toLowerCase()
      ? "摘要一致"
      : "摘要不同";
  if (t === "二维码") {
    if (!rev) return s;
    if (!file) throw Error("请选择二维码图片");
    const bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 12000000) invalid();
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
      "2d",
    )!;
    c.drawImage(bitmap, 0, 0);
    const { default: scan } = await import("jsqr");
    return (
      scan(
        c.getImageData(0, 0, bitmap.width, bitmap.height).data,
        bitmap.width,
        bitmap.height,
      )?.data || invalid()
    );
  }
  const buf = file ? new Uint8Array(await file.arrayBuffer()) : bytes(s);
  if (t === "MD5") return md5(buf);
  if (!["SHA-1", "SHA-256", "SHA-512"].includes(t)) invalid();
  return hex.encode(new Uint8Array(await crypto.subtle.digest(t, buf)));
}
self.onmessage = async ({ data: { steps, input, file } }) => {
  try {
    if (file && file.size > 32 * 1024 * 1024) throw Error("文件上限 32 MB");
    const outputs = [];
    for (const [i, p] of steps.entries()) {
      input = await transform(
        p.tool,
        input,
        p.reverse,
        p.key,
        i === 0 ? file : undefined,
      );
      if (input.length > 1000000)
        throw Error("结果超过 100 万字符，请缩小输入");
      outputs.push(input);
    }
    self.postMessage({ outputs });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : "无法转换" });
  }
};
