// colorchat.js v0.2
// v0.1 backup: colorchat-v0.1.js
// Fixes: space between name and message, name/message stay different colors,
//        kills show again (only the display string is colored, not the lookup names)
// Commands starting with / are left alone.
// Instance methods: args[0] = this

'use strict';

const nameColors = ["#ff1a1a","#ff8c1a","#ffd633","#66ff66","#33ccff","#00e6ac","#80ff80","#66b3ff","#ffb347","#7dffb3"];
const msgColors  = ["#ffffff","#ffe08a","#9be7ff","#ffb3e6","#b3ffb3","#ffd0a8","#d1b3ff","#80ffe6"];

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
function nameColor(s) { return nameColors[hash(s) % nameColors.length]; }
function msgColor(s)  { return msgColors[hash(s) % msgColors.length]; }

let stringNew = null;

function setupStringNew(mod) {
  try {
    const exp = mod.findExportByName("il2cpp_string_new");
    if (!exp || exp.isNull()) {
      console.log("[-] il2cpp_string_new not found");
      return;
    }
    stringNew = new NativeFunction(exp, "pointer", ["pointer"]);
    console.log("[+] il2cpp_string_new @ " + exp);
  } catch (e) {
    console.log("[-] string_new setup: " + e);
  }
}

function makeString(s) {
  if (!stringNew) return null;
  try {
    const p = Memory.allocUtf8String(s);
    const result = stringNew(p);
    if (!result || result.isNull()) return null;
    return result;
  } catch (e) { return null; }
}

function readStr(p) {
  if (!p || p.isNull()) return null;
  try {
    const len = p.add(0x10).readS32();
    if (len < 1 || len > 512) return null;
    const s = p.add(0x14).readUtf16String(len);
    if (!s || s.length !== len) return null;
    return s;
  } catch (e) { return null; }
}

function isCommand(s) {
  return s && s.trim().charAt(0) === "/";
}

function replaceArg(args, idx, newText) {
  try {
    const ns = makeString(newText);
    if (ns) {
      args[idx] = ns;
      return true;
    }
  } catch (e) {}
  return false;
}

function plain(s) {
  return (s || "").replace(/<[^>]+>/g, "").trim();
}

function c(color, text) {
  return "<color=" + color + ">" + text + "</color>";
}
function hasRTL(s) {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s || "");
}

// Reshape Persian like the font converters do: pick the connected letter
// form, then flip the line. The game reverses it back, so it reads correctly
// and the color tags stay left to right.
const ISO = {}, FIN = {}, INI = {}, MED = {};
function add(base, iso, fin, ini, med) {
  ISO[base] = iso; FIN[base] = fin; INI[base] = ini; MED[base] = med;
}
add(0x627,0xFE8D,0xFE8E,0xFE8D,0xFE8E); // alef
add(0x622,0xFE81,0xFE82,0xFE81,0xFE82);
add(0x628,0xFE8F,0xFE90,0xFE91,0xFE92); // beh
add(0x67E,0xFB56,0xFB57,0xFB58,0xFB59); // peh
add(0x62A,0xFE95,0xFE96,0xFE97,0xFE98); // teh
add(0x62B,0xFE99,0xFE9A,0xFE9B,0xFE9C);
add(0x62C,0xFE9D,0xFE9E,0xFE9F,0xFEA0); // jeem
add(0x686,0xFB7A,0xFB7B,0xFB7C,0xFB7D); // cheh
add(0x62D,0xFEA1,0xFEA2,0xFEA3,0xFEA4);
add(0x62E,0xFEA5,0xFEA6,0xFEA7,0xFEA8);
add(0x62F,0xFEA9,0xFEAA,0xFEA9,0xFEAA); // dal
add(0x630,0xFEAB,0xFEAC,0xFEAB,0xFEAC);
add(0x631,0xFEAD,0xFEAE,0xFEAD,0xFEAE); // reh
add(0x632,0xFEAF,0xFEB0,0xFEAF,0xFEB0);
add(0x698,0xFB8A,0xFB8B,0xFB8A,0xFB8B); // zheh
add(0x633,0xFEB1,0xFEB2,0xFEB3,0xFEB4); // seen
add(0x634,0xFEB5,0xFEB6,0xFEB7,0xFEB8);
add(0x635,0xFEB9,0xFEBA,0xFEBB,0xFEBC);
add(0x636,0xFEBD,0xFEBE,0xFEBF,0xFEC0);
add(0x637,0xFEC1,0xFEC2,0xFEC3,0xFEC4);
add(0x638,0xFEC5,0xFEC6,0xFEC7,0xFEC8);
add(0x639,0xFEC9,0xFECA,0xFECB,0xFECC);
add(0x63A,0xFECD,0xFECE,0xFECF,0xFED0);
add(0x641,0xFED1,0xFED2,0xFED3,0xFED4); // feh
add(0x642,0xFED5,0xFED6,0xFED7,0xFED8);
add(0x6A9,0xFB8E,0xFB8F,0xFB90,0xFB91); // kaf
add(0x6AF,0xFB92,0xFB93,0xFB94,0xFB95); // gaf
add(0x644,0xFEDD,0xFEDE,0xFEDF,0xFEE0); // lam
add(0x645,0xFEE1,0xFEE2,0xFEE3,0xFEE4);
add(0x646,0xFEE5,0xFEE6,0xFEE7,0xFEE8);
add(0x647,0xFEE9,0xFEEA,0xFEEB,0xFEEC);
add(0x648,0xFEED,0xFEEE,0xFEED,0xFEEE); // waw
add(0x6CC,0xFBFC,0xFBFD,0xFBFE,0xFBFF); // yeh
const NONJOIN = new Set([0x627,0x622,0x623,0x625,0x62F,0x630,0x631,0x632,0x698,0x648]);
function isPersian(cp) { return cp in ISO; }
function joins(cp) { return (cp in ISO) && !NONJOIN.has(cp); }
function reshapeWord(word) {
  const cps = [];
  for (const ch of word) cps.push(ch.codePointAt(0));
  let out = "";
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    if (!(cp in ISO)) { out += word[i]; continue; }
    const prev = i > 0 && joins(cps[i - 1]);
    const next = i + 1 < cps.length && (cps[i + 1] in ISO);
    let form;
    if (prev && next) form = MED[cp];
    else if (prev) form = FIN[cp];
    else if (next) form = INI[cp];
    else form = ISO[cp];
    out += String.fromCodePoint(form);
  }
  return out;
}
function fixPersian(s) {
  if (!hasRTL(s)) return s;
  const shaped = s.replace(/[\u0600-\u06FF]+/g, reshapeWord);
  return shaped.split("").reverse().join("");
}

// Chat rows use UPersian.RtlText. Its RtlFix reverses the whole line, which
// turns </color> into <color/> and Western digits into Persian ones.
// Reverse only the Persian words, then reverse the line, so tags and digits
// come back out the right way.
function rtlSafe(s) {
  if (!s || !hasRTL(s)) return s;
  const parts = s.split(/(<[^>]+>)/g);
  const fixed = parts.map(function (part) {
    if (!part || part.charAt(0) === "<") return part;
    return part.replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, function (w) {
      return w.split("").reverse().join("");
    });
  }).join("");
  return fixed.split("").reverse().join("");
}

// Color name and message separately, and force a ": " between them.
// We put the separator on the name so it survives however the game joins them.
function tryFormatChat(args, label) {
  try {
    const name = readStr(args[1]);
    const msg = readStr(args[2]);
    if (isCommand(name) || isCommand(msg)) return;
    if (!name || !msg) return;
    if (name.includes("<color") && msg.includes("<color")) return;

    const plainName = plain(name);
    if (!plainName || plainName.length > 40) return;

    const cleanMsg = hasRTL(msg) ? fixPersian(msg) : msg;
    const cleanName = hasRTL(plainName) ? fixPersian(plainName) : plainName;
    if (!cleanName || !cleanMsg) return;

    let coloredName = c(nameColor(plainName), cleanName) + ": ";
    const coloredMsg = c(msgColor(cleanMsg), cleanMsg);
    // the game flips the whole line when the message is Persian, so flip the
    // name tag too and it comes back out the right way
    if (hasRTL(msg)) coloredName = coloredName.split("").reverse().join("");

    replaceArg(args, 1, coloredName);
    replaceArg(args, 2, coloredMsg);
  } catch (e) {}
}

// System lines that show in chat (from the binary), besides kills/joins/leaves.
const systemVerbs = ["kicked","banned","wants to kick","just healed","gave","got","just sent",
  "deleted","emptied","removed the","painted the vehicle","repaired the vehicle",
  "looking for a mechanic","wants to be","tried to get admin","changed time","changed weather",
  "enabled siren","enabled taxi","enabled free candy","innocent","cleared the weather",
  "despawned all","started the rain","stopped the rain","server is now","turned real world",
  "uploading server"];

function isSystemLine(text) {
  if (!text || text.indexOf("<i>") < 0) return false;
  const s = plain(text).toLowerCase();
  return systemVerbs.some(v => s.indexOf(v) >= 0);
}

// Color the leading name. Leave the <i> verb text as the game wrote it.
function colorNamesOnly(text) {
  if (!text || text.includes("<color")) return null;
  // "Name1 <i>killed</i> Name2"
  let m = text.match(/^([^<]{1,40}?)\s*(<i>[^<]+<\/i>)\s*([^<]{1,40})$/);
  if (m) {
    const a = m[1].trim();
    const b = m[3].trim();
    if (a && b) return c(nameColor(a), a) + " " + m[2] + " " + c(nameColor(b), b);
  }
  // "Name<i>kicked </i>..." / "Name <i>just healed </i>..."
  m = text.match(/^([^<]{1,40}?)(\s*<i>.*)$/);
  if (m) {
    const n = m[1].trim();
    if (n && n.length <= 32) return c(nameColor(n), n) + m[2];
  }
  return null;
}

function tryFormatBroadcast(args, label) {
  try {
    const text = readStr(args[1]);
    if (!text || isCommand(text)) return;
    // already colored by the chat hooks — leave it alone
    if (text.includes("<color")) return;
    const sys = recolorSystem(text);
    if (sys) { replaceArg(args, 1, sys); return; }

    const named = colorNamesOnly(text);
    if (named) {
      replaceArg(args, 1, named);
      return;
    }

    if (text.includes(": ")) {
      const colon = text.indexOf(": ");
      const name = plain(text.slice(0, colon));
      const msg = text.slice(colon + 2);
      if (!name || isCommand(msg) || name.length > 40) return;
      replaceArg(args, 1, c(nameColor(name), name) + ": " + c(msgColor(msg), msg));
      return;
    }
    if (text.length <= 200 && !text.includes("<i>")) {
      replaceArg(args, 1, c(msgColor(text), text));
    }
  } catch (e) {}
}

// Color only the leading name. Keep the rest exactly, including any
// role color the map saved (<color=red>[ADMIN]</color> and the like).
function recolorSystem(raw) {
  if (!raw || !isSystemLine(raw)) return null;
  const m = raw.match(/^([^<]{1,40}?)(\s*<.*)$/);
  if (!m) return null;
  const n = m[1].trim();
  if (!n || n.length > 32) return null;
  return c(nameColor(n), n) + m[2];
}

function tryFormatTarget(args, label) {
  try {
    const raw = readStr(args[2]);
    const out = recolorSystem(raw);
    if (out && replaceArg(args, 2, out)) console.log("[+] system colored: " + plain(raw));
  } catch (e) {}
}

function tryFormatSystem(args, label) {
  try {
    const raw = readStr(args[1]);
    const out = recolorSystem(raw);
    if (out && replaceArg(args, 1, out)) console.log("[+] system colored: " + plain(raw));
  } catch (e) {}
}

// Kill feed display string. Names only — verb stays the original <i> text.
function tryColorKillFeed(args, label) {
  try {
    const feed = readStr(args[1]);
    if (!feed || feed.includes("<color=")) return;
    const named = colorNamesOnly(feed);
    if (named && replaceArg(args, 1, named)) console.log("[+] kill names colored");
  } catch (e) {
    console.log("[-] kill feed: " + e);
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        if (kind === "chat") tryFormatChat(args, label);
        else if (kind === "broadcast") tryFormatBroadcast(args, label);
        else if (kind === "killfeed") tryColorKillFeed(args, label);
        else if (kind === "system") tryFormatSystem(args, label);
        else if (kind === "target") tryFormatTarget(args, label);
      }
    });
    console.log("[+] hooked " + label);
  } catch (e) {
    console.log("[-] hook " + label + " failed: " + e);
  }
}

function go() {
  const mod = Process.findModuleByName("GameAssembly.so");
  if (!mod) {
    console.log("[-] GameAssembly.so not loaded");
    setTimeout(go, 2000);
    return;
  }
  console.log("[+] GameAssembly.so base=" + mod.base);
  setupStringNew(mod);
  if (!stringNew) {
    console.log("[-] no string_new, abort");
    return;
  }

  // chat — same proven hooks as v0.1
  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");
  hook(mod.base, 0x1AB31F0, "UserCode_CmdSendChat", "chat");

  // system lines are encrypted before RpcGetChat/TargetGetChat, so those
  // hooks only ever see ciphertext. Color the plaintext here instead.
  try {
    Interceptor.attach(mod.base.add(0x1915a70), {
      onEnter(args) {
        try {
          const raw = readStr(args[0]);
          const out = recolorSystem(raw);
          if (out) {
            const ns = makeString(out);
            if (ns) { args[0] = ns; console.log("[+] system colored: " + plain(raw)); }
          }
        } catch (e) {}
      }
    });
    console.log("[+] hooked MapCrypto.Encrypt");
  } catch (e) {
    console.log("[-] encrypt hook failed: " + e);
  }

  // joins and leaves never enter chat. JoinFeed/LeftFeed concat the name
  // with "<i> joined. </i>" / "<i> left. </i>" and draw it on their own row.
  try {
    Interceptor.attach(mod.base.add(0x31E6890), {
      onEnter(args) {
        try {
          const b = readStr(args[1]);
          if (b !== "<i> joined. </i>" && b !== "<i> left. </i>") return;
          const name = readStr(args[0]);
          if (!name || name.indexOf("<color") >= 0) return;
          const ns = makeString(c(nameColor(plain(name)), plain(name)));
          if (ns) { args[0] = ns; console.log("[+] feed colored: " + plain(name)); }
        } catch (e) {}
      }
    });
    console.log("[+] hooked String.Concat for joins/leaves");
  } catch (e) {
    console.log("[-] concat hook failed: " + e);
  }

  // kills — display string only, names only
  hook(mod.base, 0x1AAD5C0, "RpcBroadCastKill", "killfeed");

  console.log("[*] colorchat v0.2 ready");
}

setTimeout(go, 500);
console.log("[*] colorchat v0.2 loaded");
