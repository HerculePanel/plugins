// colorchat.js — working chat colors + fancy kills/joins/leaves
// ONLY hooks the addresses that already worked. No direct kill hooks.
// Backup: colorchat-working.js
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

function fancyKill(killer, victim) {
  return c(nameColor(plain(killer)), plain(killer)) + " " + c("#ff5555", "eliminated") + " " + c(nameColor(plain(victim)), plain(victim));
}
function fancyDie(victim) {
  return c(nameColor(plain(victim)), plain(victim)) + " " + c("#888888", "died");
}
function fancyJoin(name) {
  return c("#66ff66", "+ ") + c(nameColor(plain(name)), plain(name)) + c("#66ff66", " joined");
}
function fancyLeave(name) {
  return c("#ff8c1a", "- ") + c(nameColor(plain(name)), plain(name)) + c("#ff8c1a", " left");
}

function restyleEvent(text) {
  if (!text) return null;
  const stripped = plain(text);
  if (stripped.length > 80) return null;
  let m = stripped.match(/^(.+?)\s+killed\s+(.+)$/i);
  if (m && m[1].length < 32 && m[2].length < 32) return fancyKill(m[1], m[2]);
  m = stripped.match(/^(.+?)\s+died\.?$/i);
  if (m && m[1].length < 32) return fancyDie(m[1]);
  m = stripped.match(/^(.+?)\s+joined\.?$/i);
  if (m && m[1].length < 32) return fancyJoin(m[1]);
  m = stripped.match(/^(.+?)\s+left\.?$/i);
  if (m && m[1].length < 32) return fancyLeave(m[1]);
  return null;
}

function tryFormatChat(args, label) {
  try {
    const name = readStr(args[1]);
    const msg = readStr(args[2]);
    if (isCommand(name) || isCommand(msg)) return;
    if (!name || !msg) return;
    const event = restyleEvent(msg);
    if (event) { replaceArg(args, 2, event); return; }
    const plainName = plain(name);
    if (!plainName || plainName.length > 40) return;
    replaceArg(args, 1, c(nameColor(plainName), plainName));
    if (!msg.includes("<color")) replaceArg(args, 2, c(msgColor(msg), msg));
  } catch (e) {}
}

function tryFormatBroadcast(args, label) {
  try {
    const text = readStr(args[1]);
    if (!text || isCommand(text)) return;
    const event = restyleEvent(text);
    if (event) { replaceArg(args, 1, event); return; }
    if (text.includes(": ")) {
      const colon = text.indexOf(": ");
      const name = plain(text.slice(0, colon));
      const msg = text.slice(colon + 2);
      if (isCommand(msg)) return;
      if (name && name.length <= 40 && name.length > 0) {
        replaceArg(args, 1, c(nameColor(name), name) + ": " + c(msgColor(msg), msg));
        return;
      }
    }
    if (!text.includes("<color") && text.length <= 200) {
      replaceArg(args, 1, c(msgColor(text), text));
    }
  } catch (e) {}
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        if (kind === "chat") tryFormatChat(args, label);
        else tryFormatBroadcast(args, label);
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
  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");
  hook(mod.base, 0x1AB31F0, "UserCode_CmdSendChat", "chat");
  console.log("[*] ready — chat colors + event restyle (safe hooks only)");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
