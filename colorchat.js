// colorchat.js — robust Frida hook for LAC Linux server
// Colors player names in chat using <color=#RRGGBB>
// Logs everything so you can see if hooks fire.

'use strict';

const colors = [
  "#ff4d4d", "#ff8c1a", "#ffd633", "#66ff66",
  "#33ccff", "#9966ff", "#ff66cc", "#00e6ac",
  "#ff6666", "#66b3ff", "#ffb366", "#ffffff"
];

function pickColor(name) {
  let h = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}

function wrapName(name) {
  const n = String(name || "Player");
  if (n.includes("<color")) return n;
  return "<color=" + pickColor(n) + ">" + n + "</color>";
}

// Resolve IL2CPP helpers
let il2cpp_string_new = null;
let il2cpp_string_chars = null;

function resolveIl2Cpp() {
  const ga = Process.findModuleByName("GameAssembly.so");
  if (!ga) {
    console.log("[-] GameAssembly.so not found");
    return false;
  }
  // common export names
  const candidates = [
    "il2cpp_string_new",
    "il2cpp_string_new_utf16",
    "il2cpp_string_new_len"
  ];
  for (const name of candidates) {
    const p = Module.findExportByName("GameAssembly.so", name);
    if (p) {
      il2cpp_string_new = new NativeFunction(p, "pointer", ["pointer"]);
      console.log("[+] found " + name + " at " + p);
      break;
    }
  }
  if (!il2cpp_string_new) {
    console.log("[-] il2cpp_string_new not exported — will try raw buffer edit");
  }
  return true;
}

function makeIl2CppString(jsStr) {
  if (!il2cpp_string_new) return null;
  try {
    const cstr = Memory.allocUtf8String(jsStr);
    return il2cpp_string_new(cstr);
  } catch (e) {
    console.log("[-] string_new failed: " + e);
    return null;
  }
}

function readIl2CppString(p) {
  if (p.isNull()) return null;
  try {
    const len = p.add(0x10).readS32();
    if (len <= 0 || len > 1024) return null;
    return p.add(0x14).readUtf16String(len);
  } catch (e) {
    return null;
  }
}

function tryReplaceArg(args, idx, label) {
  try {
    const p = args[idx];
    if (p.isNull()) return false;
    const raw = readIl2CppString(p);
    if (!raw) return false;
    // only touch short name-like strings that aren't already colored
    if (raw.length > 48 || raw.includes("<color") || raw.includes("\n")) return false;
    const colored = wrapName(raw);
    console.log("[*] " + label + " arg" + idx + ": \"" + raw + "\" -> \"" + colored + "\"");
    const ns = makeIl2CppString(colored);
    if (ns && !ns.isNull()) {
      args[idx] = ns;
      console.log("[+] replaced via il2cpp_string_new");
      return true;
    }
    // fallback: in-place if it fits
    if (colored.length <= raw.length + 32) {
      p.add(0x10).writeS32(colored.length);
      p.add(0x14).writeUtf16String(colored);
      console.log("[+] replaced in-place");
      return true;
    }
  } catch (e) {
    console.log("[-] replace arg" + idx + " failed: " + e);
  }
  return false;
}

function hookAt(rva, label) {
  const base = Module.findBaseAddress("GameAssembly.so");
  if (!base) {
    console.log("[-] no GameAssembly base");
    return;
  }
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " called");
        // try first few args (this, name, message, etc.)
        for (let i = 1; i <= 4; i++) {
          if (tryReplaceArg(args, i, label)) break;
        }
      }
    });
    console.log("[+] hooked " + label + " @ " + addr);
  } catch (e) {
    console.log("[-] hook " + label + " failed: " + e);
  }
}

function start() {
  if (!resolveIl2Cpp()) {
    setTimeout(start, 2000);
    return;
  }
  // RVAs from earlier dump (v2.0.1). Change if your version differs.
  hookAt(0x1AA3F70, "BroadcastChat");
  hookAt(0x1AA1700, "CmdSendChat");
  hookAt(0x1AA17C0, "ServerHandleChat");
  console.log("[*] colorchat ready — send a chat message and watch the log");
}

setTimeout(start, 1500);
console.log("[*] colorchat.js loaded");
