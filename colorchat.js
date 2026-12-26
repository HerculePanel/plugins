// colorchat.js — robust Frida hook for LAC Linux server
// Attaches to GameAssembly.so, logs strings, tries to color short names.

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

let stringNew = null;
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
  let m = Process.findModuleByName("GameAssembly.so");
  if (m) return m;
  const all = Process.enumerateModules();
  for (const mod of all) {
    if (mod.name.toLowerCase().includes("gameassembly")) return mod;
  }
  return null;
}

function setupStringNew() {
  try {
    const exp = Module.findExportByName("GameAssembly.so", "il2cpp_string_new");
    if (!exp || exp.isNull()) {
      console.log("[-] il2cpp_string_new not exported");
      return;
    }
    stringNew = new NativeFunction(exp, "pointer", ["pointer"]);
    console.log("[+] il2cpp_string_new: " + exp);
  } catch (e) {
    console.log("[-] string_new setup failed: " + e);
    stringNew = null;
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

function tryColor(args, idx, label) {
  try {
    const raw = readStr(args[idx]);
    if (!raw) return;
    console.log("[str] " + label + " arg" + idx + " = \"" + raw + "\"");
    if (raw.length > 32 || raw.includes(" ") || raw.includes("<")) return;
    const colored = wrap(raw);
    if (stringNew) {
      try {
        const ns = stringNew(Memory.allocUtf8String(colored));
        if (ns && !ns.isNull()) {
          args[idx] = ns;
          console.log("[+] colored " + label + " arg" + idx + " via string_new");
          return;
        }
      } catch (e) {
        console.log("[-] string_new call failed: " + e);
      }
    }
    // in-place fallback
    const p = args[idx];
    if (colored.length <= raw.length + 48) {
      p.add(0x10).writeS32(colored.length);
      p.add(0x14).writeUtf16String(colored);
      console.log("[+] colored " + label + " arg" + idx + " in-place");
    }
  } catch (e) {
    console.log("[-] tryColor failed: " + e);
  }
}

function hook(rva, label) {
  if (!targetBase) return;
  const addr = targetBase.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        for (let i = 0; i <= 5; i++) tryColor(args, i, label);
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
    console.log("[-] GameAssembly.so not loaded yet");
    if (attempts < 20) setTimeout(go, 2000);
    return;
  }

  console.log("[+] using " + mod.name + " base=" + mod.base);
  targetBase = mod.base;
  setupStringNew();

  // RVAs from earlier v2.0.1 dump — may be wrong
  hook(0x1AA3F70, "BroadcastChat");
  hook(0x1AA1700, "CmdSendChat");
  hook(0x1AA17C0, "ServerHandleChat");
  hook(0x1AA4460, "SafeChatToken");

  console.log("[*] hooks ready — send a chat");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
