// colorchat.js — name always red, message random color
// Commands starting with / are left alone.
// Instance methods: args[0] = this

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

function logArgs(args) {
  for (let i = 0; i <= 5; i++) {
    const s = readStr(args[i]);
    if (s) console.log("  arg" + i + " = \"" + s + "\"");
  }
}

function tryFormatChat(args, label) {
  logArgs(args);
  const name = readStr(args[1]);
  const msg = readStr(args[2]);

  if (isCommand(name) || isCommand(msg)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }

  if (!name || !msg) {
    console.log("[-] " + label + " missing name or msg");
    return;
  }

  const plainName = name.replace(/<[^>]+>/g, "");
  if (!plainName || plainName.length > 40) return;

  const redName = "<color=#ff0000>" + plainName + "</color>";
  const coloredMsg = msg.includes("<color") ? msg : ("<color=" + pickColor(msg) + ">" + msg + "</color>");

  if (replaceArg(args, 1, redName)) console.log("[+] name -> red");
  if (replaceArg(args, 2, coloredMsg)) console.log("[+] msg colored");
}

function tryFormatBroadcast(args, label) {
  logArgs(args);
  const text = readStr(args[1]);
  if (!text) return;
  if (isCommand(text)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }
  if (text.includes(": ")) {
    const colon = text.indexOf(": ");
    const name = text.slice(0, colon).replace(/<[^>]+>/g, "");
    const msg = text.slice(colon + 2);
    if (isCommand(msg)) {
      console.log("[cmd] " + label + " skipped (broadcast)");
      return;
    }
    if (name && name.length <= 40) {
      const formatted = "<color=#ff0000>" + name + "</color>: <color=" + pickColor(msg) + ">" + msg + "</color>";
      if (replaceArg(args, 1, formatted)) console.log("[+] broadcast formatted");
      return;
    }
  }
  if (!text.includes("<color")) {
    if (replaceArg(args, 1, "<color=" + pickColor(text) + ">" + text + "</color>")) {
      console.log("[+] broadcast plain colored");
    }
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label);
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

  console.log("[*] ready — name red, message random color, commands skipped");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
