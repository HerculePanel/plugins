// colorchat-debug.js
// Diagnostic + color attempt for LAC Linux server.
// Logs every string argument on the known chat methods.
// If a short name-like string is found, tries to color it.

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

function setup() {
  const ga = Process.findModuleByName("GameAssembly.so");
  if (!ga) {
    console.log("[-] GameAssembly.so not loaded");
    return false;
  }
  console.log("[+] GameAssembly base: " + ga.base);

  const exp = Module.findExportByName("GameAssembly.so", "il2cpp_string_new");
  if (exp) {
    stringNew = new NativeFunction(exp, "pointer", ["pointer"]);
    console.log("[+] il2cpp_string_new: " + exp);
  } else {
    console.log("[-] il2cpp_string_new not exported");
  }
  return true;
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
  // only attempt on short strings that look like names
  if (raw.length > 32 || raw.includes(" ") || raw.includes("<")) return;
  const colored = wrap(raw);
  if (stringNew) {
    try {
      const ns = stringNew(Memory.allocUtf8String(colored));
      if (ns && !ns.isNull()) {
        args[idx] = ns;
        console.log("[+] colored " + label + " arg" + idx);
      }
    } catch (e) {
      console.log("[-] string_new failed: " + e);
    }
  }
}

function hook(rva, label) {
  const base = Module.findBaseAddress("GameAssembly.so");
  if (!base) return;
  const addr = base.add(rva);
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
  if (!setup()) { setTimeout(go, 2000); return; }
  // known RVAs from v2.0.1 dump — may be wrong for other versions
  hook(0x1AA3F70, "BroadcastChat");
  hook(0x1AA1700, "CmdSendChat");
  hook(0x1AA17C0, "ServerHandleChat");
  hook(0x1AA4460, "SafeChatToken");
  console.log("[*] ready — send a chat and watch this log");
}

setTimeout(go, 1000);
console.log("[*] colorchat-debug loaded");
