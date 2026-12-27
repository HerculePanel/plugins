// colorchat.js — red name + colored message, commands skipped
// Uses Frida 17 APIs and allocates new IL2CPP strings so longer text is safe.
// Backup of the previous working version: colorchat-backup.js

'use strict';

const msgColors = ["#ff8c1a","#ffd633","#66ff66","#33ccff","#9966ff","#ff66cc","#00e6ac"];

function pickColor(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return msgColors[h % msgColors.length];
}

let stringNew = null;

function setupStringNew(mod) {
  try {
    // Frida 17: module method, not Module.findExportByName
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

function tryFormat(args, label) {
  try {
    const a0 = readStr(args[0]);
    const a1 = readStr(args[1]);

    // skip commands completely
    if (isCommand(a0) || isCommand(a1)) {
      console.log("[cmd] " + label + " skipped");
      return;
    }

    // CmdSendChat / ServerHandleChat: arg0 = name, arg1 = message
    if (a0 && a1 && a0.length <= 32 && !a0.includes(" ") && !a0.includes("<")) {
      const redName = "<color=#ff4d4d>" + a0 + "</color>";
      const coloredMsg = a1.includes("<color") ? a1 : ("<color=" + pickColor(a1) + ">" + a1 + "</color>");
      if (replaceArg(args, 0, redName)) console.log("[+] name red");
      if (replaceArg(args, 1, coloredMsg)) console.log("[+] message colored");
      return;
    }

    // BroadcastChat: single string that may be "Name: message"
    if (a0 && a0.includes(": ") && !a0.includes("<")) {
      const colon = a0.indexOf(": ");
      if (colon > 0 && colon < 40) {
        const name = a0.slice(0, colon);
        const msg = a0.slice(colon + 2);
        if (isCommand(msg)) {
          console.log("[cmd] " + label + " skipped (broadcast)");
          return;
        }
        if (name.length <= 32 && !name.includes(" ")) {
          const formatted = "<color=#ff4d4d>" + name + "</color>: <color=" + pickColor(msg) + ">" + msg + "</color>";
          if (replaceArg(args, 0, formatted)) console.log("[+] broadcast formatted");
          return;
        }
      }
    }

    // fallback: color a short name red
    if (a0 && a0.length <= 32 && !a0.includes(" ") && !a0.includes("<")) {
      const red = "<color=#ff4d4d>" + a0 + "</color>";
      if (replaceArg(args, 0, red)) console.log("[+] name red (fallback)");
    }
  } catch (e) {
    console.log("[-] tryFormat: " + e);
  }
}

function hook(base, rva, label) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        tryFormat(args, label);
      }
    });
    console.log("[+] hooked " + label + " @ " + addr);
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
    console.log("[-] cannot allocate strings — aborting");
    return;
  }

  hook(mod.base, 0x1AA4F70, "BroadcastChat");
  hook(mod.base, 0x1AA2640, "CmdSendChat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat");
  hook(mod.base, 0x1AA5350, "SafeChatToken");

  console.log("[*] colorchat ready — red names, colored messages, commands skipped");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
