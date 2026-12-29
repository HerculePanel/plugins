// colorchat.js v0.2
// v0.1 backup: colorchat-v0.1.js
// Fixes: space between name and message, name/message stay different colors,
//        kills show again (only the display string is colored, not the lookup names)
// Commands starting with / are left alone.
// Instance methods: args[0] = this

'use strict';

const nameColors = ["#ff1a1a","#ff8c1a","#ffd633","#66ff66","#33ccff","#9966ff","#ff66cc","#00e6ac","#ff66ff","#80ff80"];
const msgColors  = ["#ffffff","#ffe08a","#9be7ff","#ffb3e6","#b3ffb3","#ffd0a8","#d1b3ff","#80ffe6"];

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
function nameColor(s) { return nameColors[hash(s) % nameColors.length]; }
function msgColor(s)  { return msgColors[hash(s) % msgColors.length]; }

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
  } catch (e) { return null; }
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
  try {
    const ns = makeString(newText);
    if (ns) {
      args[idx] = ns;
      return true;
    }
  } catch (e) {}
  return false;
}

function plain(s) {
  return (s || "").replace(/<[^>]+>/g, "").trim();
}

function c(color, text) {
  return "<color=" + color + ">" + text + "</color>";
}

// Color name and message separately, and force a ": " between them.
// We put the separator on the name so it survives however the game joins them.
function tryFormatChat(args, label) {
  try {
    const name = readStr(args[1]);
    const msg = readStr(args[2]);
    if (isCommand(name) || isCommand(msg)) return;
    if (!name || !msg) return;
    if (name.includes("<color") && msg.includes("<color")) return;

    const plainName = plain(name);
    if (!plainName || plainName.length > 40) return;

    const coloredName = c(nameColor(plainName), plainName) + ": ";
    const coloredMsg = msg.includes("<color") ? msg : c(msgColor(msg), msg);

    replaceArg(args, 1, coloredName);
    replaceArg(args, 2, coloredMsg);
  } catch (e) {}
}

// Color only names. Leave the original <i>verb</i> text alone.
function colorNamesOnly(text) {
  if (!text || text.includes("<color")) return null;
  // "Name1 <i>killed</i> Name2" — two names, verb untouched
  let m = text.match(/^([^<]{1,40}?)\s*(<i>[^<]+<\/i>)\s*([^<]{1,40})$/);
  if (m) {
    const a = m[1].trim();
    const b = m[3].trim();
    if (a && b) return c(nameColor(a), a) + " " + m[2] + " " + c(nameColor(b), b);
  }
  // "Name<i> joined. </i>" / "Name <i>died.</i>" / "Name <i>kicked </i>..."
  m = text.match(/^([^<]{1,40}?)(\s*<i>.*)$/);
  if (m) {
    const n = m[1].trim();
    if (n && n.length <= 32) return c(nameColor(n), n) + m[2];
  }
  return null;
}

function tryFormatBroadcast(args, label) {
  try {
    const text = readStr(args[1]);
    if (!text || isCommand(text)) return;
    if (text.includes("<color")) return;

    const named = colorNamesOnly(text);
    if (named) {
      replaceArg(args, 1, named);
      return;
    }

    if (text.includes(": ")) {
      const colon = text.indexOf(": ");
      const name = plain(text.slice(0, colon));
      const msg = text.slice(colon + 2);
      if (!name || isCommand(msg) || name.length > 40) return;
      replaceArg(args, 1, c(nameColor(name), name) + ": " + c(msgColor(msg), msg));
      return;
    }
    if (text.length <= 200 && !text.includes("<i>")) {
      replaceArg(args, 1, c(msgColor(text), text));
    }
  } catch (e) {}
}

// RpcGetChat / ShowChat — this is where joins, leaves, and system lines actually go
function tryFormatSystem(args, label) {
  try {
    const text = readStr(args[1]);
    if (!text || text.includes("<color")) return;
    const named = colorNamesOnly(text);
    if (named && replaceArg(args, 1, named)) console.log("[+] system colored: " + plain(text));
  } catch (e) {}
}

// Kill feed display string. Names only — verb stays the original <i> text.
function tryColorKillFeed(args, label) {
  try {
    const feed = readStr(args[1]);
    if (!feed || feed.includes("<color=")) return;
    const named = colorNamesOnly(feed);
    if (named && replaceArg(args, 1, named)) console.log("[+] kill names colored");
  } catch (e) {
    console.log("[-] kill feed: " + e);
  }
}

function hook(base, rva, label, kind) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        if (kind === "chat") tryFormatChat(args, label);
        else if (kind === "broadcast") tryFormatBroadcast(args, label);
        else if (kind === "killfeed") tryColorKillFeed(args, label);
        else if (kind === "system") tryFormatSystem(args, label);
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

  // chat — same proven hooks as v0.1
  hook(mod.base, 0x1AA2640, "CmdSendChat", "chat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat", "chat");
  hook(mod.base, 0x1AA4F70, "BroadcastChat", "broadcast");
  hook(mod.base, 0x1AB31F0, "UserCode_CmdSendChat", "chat");

  // joins, leaves, and other system lines go out through these
  hook(mod.base, 0x1AA4FB0, "RpcGetChat", "system");
  hook(mod.base, 0x1AB3D90, "UserCode_RpcGetChat", "system");
  hook(mod.base, 0x1AAC9E0, "ShowChat", "system");
  hook(mod.base, 0x1AACE50, "LocalChat", "system");

  // kills — display string only, names only
  hook(mod.base, 0x1AAD5C0, "RpcBroadCastKill", "killfeed");
  hook(mod.base, 0x1AB4860, "UserCode_RpcBroadCastKill", "killfeed");

  // joins/leaves are built with String.Concat and sent straight to the UI,
  // never through the chat hooks. Color the result when one side is the feed tag.
  try {
    const concat = mod.base.add(0x31E6890);
    Interceptor.attach(concat, {
      onEnter(args) {
        this.color = null;
        const a = readStr(args[0]);
        const b = readStr(args[1]);
        const hit = (s) => s && (s.indexOf("joined") >= 0 || s.indexOf("left") >= 0);
        if (!hit(a) && !hit(b)) return;
        const line = (a || "") + (b || "");
        const named = colorNamesOnly(line);
        if (named) this.color = named;
      },
      onLeave(retval) {
        if (!this.color) return;
        const s = makeString(this.color);
        if (s) retval.replace(s);
      }
    });
    console.log("[+] hooked String.Concat for joins/leaves");
  } catch (e) {
    console.log("[-] concat hook failed: " + e);
  }

  console.log("[*] colorchat v0.2 ready");
}

setTimeout(go, 500);
console.log("[*] colorchat v0.2 loaded");
