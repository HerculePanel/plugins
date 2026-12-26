// colorchat.js — diagnostic + color for LAC Linux
// Lists modules, waits for GameAssembly (or falls back to main binary),
// then hooks chat methods and tries to color short name strings.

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
  // 1. exact name
  let m = Process.findModuleByName("GameAssembly.so");
  if (m) return m;
  // 2. any module with GameAssembly in the name
  const all = Process.enumerateModules();
  for (const mod of all) {
    if (mod.name.toLowerCase().includes("gameassembly")) return mod;
  }
  // 3. main executable (Unity sometimes links IL2CPP in)
  const main = Process.enumerateModules()[0];
  if (main && (main.name.includes("LAC") || main.name.endsWith(".x86_64"))) return main;
  return null;
}

function setupStringNew(mod) {
  const exp = Module.findExportByName(mod.name, "il2cpp_string_new")
           || Module.findExportByName(null, "il2cpp_string_new");
  if (exp) {
    stringNew = new NativeFunction(exp, "pointer", ["pointer"]);
    console.log("[+] il2cpp_string_new: " + exp);
  } else {
    console.log("[-] il2cpp_string_new not found");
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
  const raw = readStr(args[idx]);
  if (!raw) return;
  console.log("[str] " + label + " arg" + idx + " = \"" + raw + "\"");
  if (raw.length > 32 || raw.includes(" ") || raw.includes("<")) return;
  const colored = wrap(raw);
  if (!stringNew) return;
  try {
    const ns = stringNew(Memory.allocUtf8String(colored));
    if (ns && !ns.isNull()) {
      args[idx] = ns;
      console.log("[+] colored " + label + " arg" + idx);
    }
  } catch (e) {
    console.log("[-] color failed: " + e);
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
  if (attempts === 1 || attempts % 5 === 0) listModules();

  const mod = findTarget();
  if (!mod) {
    console.log("[-] no target module yet");
    if (attempts < 30) setTimeout(go, 2000);
    return;
  }

  console.log("[+] using module: " + mod.name + " base=" + mod.base);
  targetBase = mod.base;
  setupStringNew(mod);

  // RVAs from earlier v2.0.1 dump — may be wrong
  hook(0x1AA3F70, "BroadcastChat");
  hook(0x1AA1700, "CmdSendChat");
  hook(0x1AA17C0, "ServerHandleChat");
  hook(0x1AA4460, "SafeChatToken");

  console.log("[*] hooks installed — send a chat");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
