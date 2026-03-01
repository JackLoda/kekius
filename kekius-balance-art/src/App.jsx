import { useMemo, useState } from "react";
import { BrowserProvider, Contract, formatUnits } from "ethers";

const KEKIUS = "0x26E550AC11B26f78A04489d5F20f24E3559f7Dd9";

const ERC20_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
];

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function hash01(str) {
  // детерминированный 0..1 из строки (простой)
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // uint32 -> 0..1
  return (h >>> 0) / 4294967295;
}

function shortAddr(a) {
  if (!a) return "";
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export default function App() {
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [address, setAddress] = useState("");
  const [tokenMeta, setTokenMeta] = useState({ name: "", symbol: "", decimals: 18 });
  const [balance, setBalance] = useState({ raw: null, formatted: "" });
  const [imgUrl, setImgUrl] = useState("");

  const hasMetaMask = typeof window !== "undefined" && window.ethereum;

  const kekiusContract = useMemo(() => {
    if (!provider) return null;
    return new Contract(KEKIUS, ERC20_ABI, provider);
  }, [provider]);

  async function connect() {
    try {
      setStatus("");
      if (!hasMetaMask) {
        setStatus("MetaMask не найден. Установи расширение/кошелек с поддержкой EIP-1193.");
        return;
      }

      const p = new BrowserProvider(window.ethereum);
      // запрос аккаунтов
      await p.send("eth_requestAccounts", []);
      const signer = await p.getSigner();
      const addr = await signer.getAddress();
      const net = await p.getNetwork();

      setProvider(p);
      setAddress(addr);
      setChainId(Number(net.chainId));
      setStatus("Кошелек подключен.");

      // слушаем смену аккаунта/сети
      window.ethereum.on?.("accountsChanged", () => {
        setStatus("Аккаунт сменился — обнови баланс.");
      });
      window.ethereum.on?.("chainChanged", () => {
        setStatus("Сеть сменилась — обнови баланс.");
      });
    } catch (e) {
      setStatus(e?.message ?? "Ошибка подключения");
    }
  }

  async function loadBalance() {
    try {
      setStatus("");
      if (!provider || !kekiusContract || !address) {
        setStatus("Сначала подключи кошелек.");
        return;
      }

      // читаем мету (иногда контракты могут revert — обернем)
      let name = "";
      let symbol = "";
      let decimals = 18;

      try { name = await kekiusContract.name(); } catch {}
      try { symbol = await kekiusContract.symbol(); } catch {}
      try { decimals = await kekiusContract.decimals(); } catch {}

      setTokenMeta({ name, symbol, decimals });

      const raw = await kekiusContract.balanceOf(address);
      const formatted = formatUnits(raw, decimals);

      setBalance({ raw, formatted });
      setStatus("Баланс загружен.");
      generateImage({ address, chainId, name, symbol, formatted });
    } catch (e) {
      setStatus(e?.message ?? "Ошибка чтения баланса");
    }
  }

  function generateImage({ address, chainId, name, symbol, formatted }) {
    // canvas 1080x1080
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");

    // детерминированные параметры из адреса + баланса
    const seedA = hash01(address);
    const seedB = hash01(String(formatted).slice(0, 20));
    const seedC = hash01(`${address}:${chainId ?? ""}:${symbol ?? ""}`);

    // фон — градиент
    const g = ctx.createLinearGradient(0, 0, 1080, 1080);
    // без “стиля”, но градиент ок — цвета вычислим
    const c1 = `hsl(${Math.floor(seedA * 360)}, 70%, 45%)`;
    const c2 = `hsl(${Math.floor(seedB * 360)}, 75%, 35%)`;
    const c3 = `hsl(${Math.floor(seedC * 360)}, 65%, 55%)`;
    g.addColorStop(0, c1);
    g.addColorStop(0.6, c2);
    g.addColorStop(1, c3);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1080);

    // декоративные круги
    const circles = 18 + Math.floor(seedB * 25);
    for (let i = 0; i < circles; i++) {
      const t = i / circles;
      const x = 1080 * (hash01(`${seedA}:${i}:x`) * 0.9 + 0.05);
      const y = 1080 * (hash01(`${seedB}:${i}:y`) * 0.9 + 0.05);
      const r = 20 + hash01(`${seedC}:${i}:r`) * 180;
      const alpha = 0.06 + 0.12 * (1 - t);

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fill();
    }

    // затемнение снизу под текст
    const g2 = ctx.createLinearGradient(0, 680, 0, 1080);
    g2.addColorStop(0, "rgba(0,0,0,0)");
    g2.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 680, 1080, 400);

    // текст
    const title = symbol ? symbol : "KEKIUS";
    const tokenName = name ? name : "Token";
    const addr = shortAddr(address);
    const net = chainId ? `chainId: ${chainId}` : "chainId: ?";
    const bal = formatted;

    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.font = "700 88px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText(title, 72, 820);

    ctx.fillStyle = "rgba(255,255,255,0.90)";
    ctx.font = "500 34px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText(tokenName, 72, 870);

    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.font = "700 54px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    // баланс режем, чтобы не улетал
    const balShort = bal.length > 18 ? `${bal.slice(0, 18)}…` : bal;
    ctx.fillText(`Balance: ${balShort}`, 72, 950);

    ctx.fillStyle = "rgba(255,255,255,0.80)";
    ctx.font = "500 30px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText(`Wallet: ${addr}   •   ${net}`, 72, 1008);

    // водяной знак
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = "600 26px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText("Generated from on-chain balance (read-only)", 72, 1052);

    const url = canvas.toDataURL("image/png");
    setImgUrl(url);
  }

  function download() {
    if (!imgUrl) return;
    const a = document.createElement("a");
    a.href = imgUrl;
    a.download = "kekius-balance.png";
    a.click();
  }

  return (
    <div style={{ maxWidth: 980, margin: "32px auto", padding: 16, fontFamily: "system-ui" }}>
      <h1 style={{ marginBottom: 8 }}>KEKIUS Balance → Art</h1>
      <div style={{ opacity: 0.8, marginBottom: 18 }}>
        Контракт: <code>{KEKIUS}</code>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <button onClick={connect} style={{ padding: "10px 14px", cursor: "pointer" }}>
          Connect MetaMask
        </button>
        <button onClick={loadBalance} style={{ padding: "10px 14px", cursor: "pointer" }}>
          Load KEKIUS balance
        </button>
        <button onClick={download} disabled={!imgUrl} style={{ padding: "10px 14px", cursor: "pointer" }}>
          Download PNG
        </button>
      </div>

      <div style={{ marginBottom: 12, color: status ? "#333" : "#999" }}>
        {status || "—"}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ padding: 14, border: "1px solid #ddd", borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>Wallet</h3>
          <div><b>Address:</b> {address || "—"}</div>
          <div><b>ChainId:</b> {chainId ?? "—"}</div>
          <hr />
          <h3 style={{ marginTop: 0 }}>Token</h3>
          <div><b>Name:</b> {tokenMeta.name || "—"}</div>
          <div><b>Symbol:</b> {tokenMeta.symbol || "—"}</div>
          <div><b>Decimals:</b> {String(tokenMeta.decimals ?? "—")}</div>
          <hr />
          <div><b>Balance:</b> {balance.formatted || "—"}</div>
        </div>

        <div style={{ padding: 14, border: "1px solid #ddd", borderRadius: 12, minHeight: 420 }}>
          <h3 style={{ marginTop: 0 }}>Generated image</h3>
          {imgUrl ? (
            <img src={imgUrl} alt="generated" style={{ width: "100%", borderRadius: 16 }} />
          ) : (
            <div style={{ opacity: 0.7 }}>
              Подключи MetaMask → загрузи баланс → появится картинка.
            </div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 18, opacity: 0.8, fontSize: 14, lineHeight: 1.4 }}>
        <b>Важно по безопасности:</b> это приложение делает только <i>read-only</i> вызовы (balanceOf/decimals/name/symbol).
        Никогда не подтверждай транзакции, approve или “подпись разрешения” на неизвестных сайтах.
      </div>
    </div>
  );
}