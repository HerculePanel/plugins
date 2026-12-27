// colorchat.js — stable name color + fancy kills / joins / leaves
// Based on the working version. Backup: colorchat-working.js
// Commands starting with / are left alone.
// Instance methods: args[0] = this

'use strict';

const nameColors = ["#ff4d4d","#ff8c1a","#ffd633","#66ff66","#33ccff","#9966ff","#ff66cc","#00e6ac","#ff66ff","#80ff80"];
const msgColors  = ["#ffb366","#fff099","#b3ffb3","#99e6ff","#d1b3ff","#ffb3e6","#80ffe6","#ffe6b3"];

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
  } catch (e) {
    console.log("[-] makeString: " + e);
    return null;
  }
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
  const ns = makeString(newText);
  if (ns) {
    args[idx] = ns;
    return true;
  }
  return false;
}

function plain(s) {
  return (s || "").replace(/<[^>]+>/g, "").trim();
}

function c(color, text) {
  return "<color=" + color + ">" + text + "</color>";
}

// ---- fancy event formatters ----

function fancyKill(killer, victim, describe) {
  const k = plain(killer);
  const v = plain(victim);
  const d = plain(describe);
  let out = c(nameColor(k), k) + " " + c("#ff5555", "⚔ eliminated") + " " + c(nameColor(v), v);
  if (d) out += " " + c("#aaaaaa", "(" + d + ")");
  return out;
}

function fancyDie(victim) {
  const v = plain(victim);
  return c(nameColor(v), v) + " " + c("#888888", "💀 died");
}

function fancyJoin(name) {
  const n = plain(name);
  return c("#66ff66", "✚ ") + c(nameColor(n), n) + c("#66ff66", " joined the city");
}

function fancyLeave(name) {
  const n = plain(name);
  return c("#ff8c1a", "✖ ") + c(nameColor(n), n) + c("#ff8c1a", " left the city");
}

// Detect already-formatted chat lines and restyle them
function restyleEvent(text) {
  if (!text) return null;
  const raw = text;
  const stripped = plain(text);

  // "Name killed Victim" or "Name <i>killed</i> Victim"
  let m = stripped.match(/^(.+?)\s+killed\s+(.+)$/i);
  if (m) return fancyKill(m[1], m[2], "");

  // "Name died" / "Name died."
  m = stripped.match(/^(.+?)\s+died\.?$/i);
  if (m) return fancyDie(m[1]);

  // "Name joined" / "Name joined."
  m = stripped.match(/^(.+?)\s+joined\.?$/i);
  if (m) return fancyJoin(m[1]);

  // "Name left" / "Name left."
  m = stripped.match(/^(.+?)\s+left\.?$/i);
  if (m) return fancyLeave(m[1]);

  return null;
}

// ---- chat (same as working version) ----

function tryFormatChat(args, label) {
  const name = readStr(args[1]);
  const msg = readStr(args[2]);

  if (isCommand(name) || isCommand(msg)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }
  if (!name || !msg) return;

  // if the "message" is actually an event line, restyle it
  const event = restyleEvent(msg);
  if (event) {
    if (replaceArg(args, 2, event)) console.log("[+] event in chat restyled");
    return;
  }

  const plainName = plain(name);
  if (!plainName || plainName.length > 40) return;

  const coloredName = c(nameColor(plainName), plainName);
  const coloredMsg  = msg.includes("<color") ? msg : c(msgColor(msg), msg);

  if (replaceArg(args, 1, coloredName)) console.log("[+] name colored");
  if (replaceArg(args, 2, coloredMsg)) console.log("[+] msg colored");
}

function tryFormatBroadcast(args, label) {
  const text = readStr(args[1]);
  if (!text) return;
  if (isCommand(text)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }

  const event = restyleEvent(text);
  if (event) {
    if (replaceArg(args, 1, event)) console.log("[+] " + label + " event restyled");
    return;
  }

  if (text.includes(": ")) {
    const colon = text.indexOf(": ");
    const name = plain(text.slice(0, colon));
    const msg = text.slice(colon + 2);
    if (isCommand(msg)) return;
    if (name && name.length <= 40) {
      const formatted = c(nameColor(name), name) + ": " + c(msgColor(msg), msg);
      if (replaceArg(args, 1, formatted)) console.log("[+] broadcast formatted");
      return;
    }
  }
  if (!text.includes("<color")) {
    if (replaceArg(args, 1, c(msgColor(text), text))) {
      console.log("[+] broadcast plain colored");
    }
  }
}

// ---- direct kill hooks ----

function tryFormatKillCmd(args, label) {
  // instance: args[1]=target/killer, args[2]=deadTarget, args[3]=describe
  const killer = readStr(args[1]);
  const victim = readStr(args[2]);
  const describe = readStr(args[3]);
  if (!killer || !victim) return;
  // replace the three strings with styled versions so whatever builds the feed uses them
  const k = plain(killer);
  const v = plain(victim);
  const d = plain(describe);
  if (replaceArg(args, 1, c(nameColor(k), k))) console.log("[+] kill killer colored");
  if (replaceArg(args, 2, c(nameColor(v), v))) console.log("[+] kill victim colored");
  if (d && replaceArg(args, 3, c("#aaaaaa", d))) console.log("[+] kill describe colored");
}

function tryFormatKillRpc(args, label) {
  // instance: args[1]=feed string, args[2]=deadTarget
  const feed = readStr(args[1]);
  if (!feed) return;
  const event = restyleEvent(feed);
  if (event && replaceArg(args, 1, event)) {
    console.log("[+] kill feed restyled");
    return;
  }
  // if it doesn't match a pattern, still color the victim name
  const victim = readStr(args[2]);
  if (victim) {
    const v = plain(victim);
    if (replaceArg(args, 2, c(nameColor(v), v))) console.log("[+] kill victim colored");
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        if (kind === "chat") tryFormatChat(args, label);
        else if (kind === "broadcast") tryFormatBroadcast(args, label);
        else if (kind === "killcmd") tryFormatKillCmd(args, label);
        else if (kind === "killrpc") tryFormatKillRpc(args, label);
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

  // normal chat
  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");
  hook(mod.base, 0x1AB31F0, "UserCode_CmdSendChat", "chat");
  hook(mod.base, 0x1AAB9E0, "ShowChat", "broadcast");

  // kills
  hook(mod.base, 0x1AABE90, "CmdBroadCastKill", "killcmd");
  hook(mod.base, 0x1AAB000, "BroadCastKill", "killcmd");
  hook(mod.base, 0x1AAC5C0, "RpcBroadCastKill", "killrpc");
  hook(mod.base, 0x1AB3480, "UserCode_CmdBroadCastKill", "killcmd");
  hook(mod.base, 0x1AB3860, "UserCode_RpcBroadCastKill", "killrpc");

  console.log("[*] ready — chat colors + fancy kills/joins/leaves");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
