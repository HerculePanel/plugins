// colorchat.js — red name + colored message, commands skipped
// IL2CPP instance methods: args[0] = this, real params start at args[1]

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
  const raw = readStr(args[idx]);
  if (raw && newText.length <= raw.length + 32) {
    try {
      args[idx].add(0x10).writeS32(newText.length);
      args[idx].add(0x14).writeUtf16String(newText);
      return true;
    } catch (e) {}
  }
  return false;
}

function logArgs(args, label) {
  for (let i = 0; i <= 4; i++) {
    const s = readStr(args[i]);
    if (s) console.log("  arg" + i + " = \"" + s + "\"");
  }
}

function tryFormatChat(args, label) {
  const name = readStr(args[1]);
  const msg = readStr(args[2]);
  logArgs(args, label);

  if (isCommand(name) || isCommand(msg)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }

  if (name && msg && name.length <= 32 && !name.includes(" ") && !name.includes("<")) {
    const redName = "<color=#ff4d4d>" + name + "</color>";
    const coloredMsg = msg.includes("<color") ? msg : ("<color=" + pickColor(msg) + ">" + msg + "</color>");
    if (replaceArg(args, 1, redName)) console.log("[+] name red");
    if (replaceArg(args, 2, coloredMsg)) console.log("[+] message colored");
    return;
  }

  for (let i = 1; i <= 3; i++) {
    const s = readStr(args[i]);
    if (s && s.length <= 32 && !s.includes(" ") && !s.includes("<") && !isCommand(s)) {
      if (replaceArg(args, i, "<color=#ff4d4d>" + s + "</color>")) {
        console.log("[+] colored short token arg" + i);
      }
    }
  }
}

function tryFormatBroadcast(args, label) {
  const text = readStr(args[1]);
  logArgs(args, label);
  if (!text) return;
  if (isCommand(text)) {
    console.log("[cmd] " + label + " skipped");
    return;
  }
  if (text.includes(": ") && !text.includes("<")) {
    const colon = text.indexOf(": ");
    if (colon > 0 && colon < 40) {
      const name = text.slice(0, colon);
      const msg = text.slice(colon + 2);
      if (isCommand(msg)) {
        console.log("[cmd] " + label + " skipped (broadcast)");
        return;
      }
      if (name.length <= 32 && !name.includes(" ")) {
        const formatted = "<color=#ff4d4d>" + name + "</color>: <color=" + pickColor(msg) + ">" + msg + "</color>";
        if (replaceArg(args, 1, formatted)) console.log("[+] broadcast formatted");
        return;
      }
    }
  }
  if (!text.includes("<") && text.length <= 200) {
    if (replaceArg(args, 1, "<color=" + pickColor(text) + ">" + text + "</color>")) {
      console.log("[+] broadcast message colored");
    }
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        if (kind === "chat") tryFormatChat(args, label);
        else if (kind === "broadcast") tryFormatBroadcast(args, label);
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

  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");
  hook(mod.base, 0x1AB31F0, "UserCode_CmdSendChat", "chat");

  console.log("[*] colorchat ready — red names, colored messages, commands skipped");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
