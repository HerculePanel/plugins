// colorchat.js — safe diagnostic + color for LAC Linux
// Only hooks addresses that look like real code. Logs everything.
// Uses in-place string edit (il2cpp_string_new is broken on this Frida).

'use strict';

const colors = ["#ff4d4d","#ff8c1a","#ffd633","#66ff66","#33ccff","#9966ff","#ff66cc","#00e6ac"];

function pickColor(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}
function wrap(s) {
  if (s.includes("<color")) return s;
  return "<color=" + pickColor(s) + ">" + s + "</color>";
}

let targetBase = null;
let attempts = 0;

function listModules() {
  console.log("===== MODULES =====");
  Process.enumerateModules().forEach(m => {
    console.log(m.name + "  base=" + m.base + "  size=" + m.size);
  });
  console.log("===== END MODULES =====");
}

function findTarget() {
  return Process.findModuleByName("GameAssembly.so");
}

function looksLikeCode(addr) {
  try {
    const b0 = addr.readU8();
    const b1 = addr.add(1).readU8();
    // common x64 prologues: push rbp (55), mov rbp,rsp (48 89 e5), etc.
    if (b0 === 0x55) return true;                 // push rbp
    if (b0 === 0x48 && (b1 === 0x89 || b1 === 0x83)) return true;
    if (b0 === 0x41 || b0 === 0x53 || b0 === 0x56) return true; // push rXX
    return false;
  } catch (e) {
    return false;
  }
}

function readStr(p) {
  if (!p || p.isNull()) return null;
  try {
    const len = p.add(0x10).readS32();
    if (len < 1 || len > 256) return null;
    const s = p.add(0x14).readUtf16String(len);
    if (!s || s.length !== len) return null;
    return s;
  } catch (e) { return null; }
}

function tryColor(args, idx, label) {
  try {
    const raw = readStr(args[idx]);
    if (!raw) return;
    console.log("[str] " + label + " arg" + idx + " = \"" + raw + "\"");
    if (raw.length > 32 || raw.includes(" ") || raw.includes("<")) return;
    const colored = wrap(raw);
    const p = args[idx];
    // only rewrite if the new string fits in the existing buffer + a little
    if (colored.length <= raw.length + 32) {
      p.add(0x10).writeS32(colored.length);
      p.add(0x14).writeUtf16String(colored);
      console.log("[+] colored " + label + " arg" + idx);
    }
  } catch (e) {
    console.log("[-] tryColor: " + e);
  }
}

function hook(rva, label) {
  if (!targetBase) return;
  const addr = targetBase.add(rva);
  if (!looksLikeCode(addr)) {
    console.log("[-] skip " + label + " @ " + addr + " (not code)");
    return;
  }
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        for (let i = 0; i <= 4; i++) tryColor(args, i, label);
      }
    });
    console.log("[+] hooked " + label + " @ " + addr);
  } catch (e) {
    console.log("[-] hook " + label + " failed: " + e);
  }
}

function go() {
  attempts++;
  console.log("[*] attempt " + attempts);
  if (attempts === 1) listModules();

  const mod = findTarget();
  if (!mod) {
    console.log("[-] GameAssembly.so not loaded");
    if (attempts < 15) setTimeout(go, 2000);
    return;
  }

  console.log("[+] using " + mod.name + " base=" + mod.base);
  targetBase = mod.base;

  // only the ones that previously looked valid
  hook(0x1AA3F70, "BroadcastChat");
  hook(0x1AA1700, "CmdSendChat");
  hook(0x1AA4460, "SafeChatToken");

  console.log("[*] ready — send a chat and watch for [>] lines");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
