// colorchat.js — correct RVAs for LAC Linux v2.0.1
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

function readStr(p) {
  if (!p || p.isNull()) return null;
  try {
    const len = p.add(0x10).readS32();
    if (len < 1 || len > 256) return null;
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
    // color short tokens (names / prefixes), skip long messages and already-colored text
    if (raw.length > 32 || raw.includes(" ") || raw.includes("<")) return;
    const colored = wrap(raw);
    const p = args[idx];
    if (colored.length <= raw.length + 32) {
      p.add(0x10).writeS32(colored.length);
      p.add(0x14).writeUtf16String(colored);
      console.log("[+] colored " + label + " arg" + idx);
    }
  } catch (e) {
    console.log("[-] tryColor: " + e);
  }
}

function hook(base, rva, label) {
  const addr = base.add(rva);
  try {
    Interceptor.attach(addr, {
      onEnter(args) {
        console.log("[>] " + label + " entered");
        for (let i = 0; i <= 4; i++) tryColor(args, i, label);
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

  // correct RVAs from v2.0.1 dump
  hook(mod.base, 0x1AA4F70, "BroadcastChat");
  hook(mod.base, 0x1AA2640, "CmdSendChat");
  hook(mod.base, 0x1AA27C0, "ServerHandleChat");
  hook(mod.base, 0x1AA5350, "SafeChatToken");

  console.log("[*] colorchat ready — send a chat");
}

setTimeout(go, 500);
console.log("[*] colorchat loaded");
