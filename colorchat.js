// colorchat.js — Frida hook for LAC (Los Angeles Crimes) Linux server
// Wraps player names in <color=#RRGGBB> tags on BroadcastChat / ShowChat
// Usage: frida -p <PID> -l colorchat.js
// or:    frida -n LAC_Linux_v2.0.1 -l colorchat.js

'use strict';

const colors = [
  "#ff4d4d", "#ff8c1a", "#ffd633", "#66ff66",
  "#33ccff", "#9966ff", "#ff66cc", "#ffffff",
  "#00e6ac", "#ff6666", "#66b3ff", "#ffb366"
];

function pickColor(name) {
  let h = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}

function wrapName(name) {
  const n = String(name || "Player");
  return "<color=" + pickColor(n) + ">" + n + "</color>";
}

function tryHook(rva, label) {
  try {
    const base = Module.findBaseAddress("GameAssembly.so");
    if (!base) {
      console.log("[-] GameAssembly.so not loaded yet");
      return;
    }
    const addr = base.add(rva);
    Interceptor.attach(addr, {
      onEnter(args) {
        // IL2CPP string is usually args[1] or args[2] depending on method
        // We try to rewrite the first Il2CppString we can read
        for (let i = 1; i <= 3; i++) {
          try {
            const p = args[i];
            if (p.isNull()) continue;
            // Il2CppString: length at +0x10, chars at +0x14 (UTF-16)
            const len = p.add(0x10).readS32();
            if (len <= 0 || len > 512) continue;
            const raw = p.add(0x14).readUtf16String(len);
            if (!raw) continue;
            // crude: if it looks like a name (no spaces or short), wrap it
            if (raw.length > 0 && raw.length < 32 && !raw.includes("<color")) {
              const colored = wrapName(raw);
              const ns = Memory.allocUtf16String(colored);
              // write back length + pointer is hard; instead patch the string buffer in place if it fits
              if (colored.length <= len + 16) {
                p.add(0x10).writeS32(colored.length);
                p.add(0x14).writeUtf16String(colored);
                console.log("[+] " + label + " colored: " + raw + " -> " + colored);
              }
            }
            break;
          } catch (e) {}
        }
      }
    });
    console.log("[+] hooked " + label + " at " + addr);
  } catch (e) {
    console.log("[-] hook " + label + " failed: " + e);
  }
}

// RVAs from dump (v2.0.1 era). Adjust if your version differs.
// BroadcastChat ~ 0x1AA3F70, ShowChat / CmdSendChat nearby
setTimeout(function () {
  tryHook(0x1AA3F70, "BroadcastChat");
  tryHook(0x1AA1700, "CmdSendChat");
  tryHook(0x1AA17C0, "ServerHandleChat");
}, 2000);

console.log("[*] colorchat.js loaded");
