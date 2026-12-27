// colorchat.js — name in red, message in random color
// Commands starting with / are left untouched so they still run.
// Backup of the previous working version is colorchat-backup.js

'use strict';

const msgColors = ["#ff8c1a","#ffd633","#66ff66","#33ccff","#9966ff","#ff66cc","#00e6ac","#ff66ff"];

function pickColor(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return msgColors[h % msgColors.length];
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

function writeStr(p, s) {
  try {
    p.add(0x10).writeS32(s.length);
    p.add(0x14).writeUtf16String(s);
    return true;
  } catch (e) {
    console.log("[-] writeStr failed: " + e);
    return false;
  }
}

function isCommand(s) {
  if (!s) return false;
  const t = s.trim();
  return t.startsWith("/") || t.startsWith("\\");
}

function colorName(name) {
  return "<color=#ff4d4d>" + name + "</color>";
}

function colorMsg(msg) {
  if (msg.includes("<color")) return msg;
  return "<color=" + pickColor(msg) + ">" + msg + "</color>";
}

function tryFormatChat(args, nameIdx, msgIdx, label) {
  try {
    const name = readStr(args[nameIdx]);
    const msg = readStr(args[msgIdx]);
    if (!msg) return;

    // leave commands alone
    if (isCommand(msg)) {
      console.log("[cmd] " + label + " skipped (command): " + msg);
      return;
    }

    console.log("[chat] " + label + " name=\"" + (name || "") + "\" msg=\"" + msg + "\"");

    // color the name red if we have one and it isn't already colored
    if (name && !name.includes("<color") && name.length <= 32) {
      const coloredName = colorName(name);
      if (coloredName.length <= name.length + 32) {
        writeStr(args[nameIdx], coloredName);
        console.log("[+] name colored red");
      }
    }

    // color the message
    if (!msg.includes("<color") && msg.length <= 200) {
      const coloredMsg = colorMsg(msg);
      if (coloredMsg.length <= msg.length + 32) {
        writeStr(args[msgIdx], coloredMsg);
        console.log("[+] message colored");
      }
    }
  } catch (e) {
    console.log("[-] tryFormatChat: " + e);
  }
}

function tryFormatBroadcast(args, textIdx, label) {
  try {
    const text = readStr(args[textIdx]);
    if (!text) return;
    if (isCommand(text)) {
      console.log("[cmd] " + label + " skipped (command): " + text);
      return;
    }
    // if it already looks like "Name: message", split and recolor
    const colon = text.indexOf(": ");
    if (colon > 0 && colon < 40) {
      const name = text.slice(0, colon);
      const msg = text.slice(colon + 2);
      if (isCommand(msg)) {
        console.log("[cmd] " + label + " skipped (command in broadcast)");
        return;
      }
      const formatted = colorName(name) + ": " + colorMsg(msg);
      if (formatted.length <= text.length + 64) {
        writeStr(args[textIdx], formatted);
        console.log("[+] broadcast formatted");
      }
      return;
    }
    // plain message
    if (!text.includes("<color") && text.length <= 200) {
      const colored = colorMsg(text);
      if (colored.length <= text.length + 32) {
        writeStr(args[textIdx], colored);
        console.log("[+] broadcast message colored");
      }
    }
  } catch (e) {
    console.log("[-] tryFormatBroadcast: " + e);
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        if (kind === "chat") {
          // CmdSendChat / ServerHandleChat: arg0=name/prefix, arg1=message
          tryFormatChat(args, 0, 1, label);
        } else if (kind === "broadcast") {
          tryFormatBroadcast(args, 0, label);
        }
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

  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");

  console.log("[*] colorchat ready — names red, messages colored, commands skipped");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
