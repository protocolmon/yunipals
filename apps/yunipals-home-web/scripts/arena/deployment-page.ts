export {};
declare const PACKAGE_SHA256: string;
type Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, handler: () => void): void;
};
type Plan = {
  chainId: number;
  config: { admin: string };
  transaction: {
    from: string;
    data: string;
    nonce: number;
    gas: string;
    value: string;
  };
  addresses: { arena: string; comics: string };
};
type Observation = {
  packageHash: string;
  state: string;
  checkedAt: number;
  message: string;
  indexedBlock?: string;
};
const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const status = element("status"),
  error = element("error"),
  connect = element<HTMLButtonElement>("connect"),
  send = element<HTMLButtonElement>("send"),
  recover = element<HTMLButtonElement>("recover"),
  wallet = element<HTMLSelectElement>("wallet");
const storageKey = `yunipals/comic-deployment/${PACKAGE_SHA256}`;
const providers = new Map<string, Provider>();
let provider: Provider | undefined,
  account = "",
  plan: Plan,
  observation: Observation | undefined,
  busy = false;
let saved: { intent?: boolean; hash?: string } = {};
try {
  saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
} catch {
  saved = { intent: true };
}
function save() {
  localStorage.setItem(storageKey, JSON.stringify(saved));
}
function render() {
  send.disabled =
    busy ||
    !plan ||
    account.toLowerCase() !== plan.config.admin.toLowerCase() ||
    !!saved.hash ||
    !!saved.intent ||
    observation?.state !== "ready" ||
    Date.now() - observation.checkedAt > 30000;
  connect.disabled = busy || providers.size === 0;
  recover.disabled = busy;
  element("connected").textContent = account
    ? `Connected: ${account}`
    : "Connect the arena admin wallet.";
  if (saved.hash) element<HTMLInputElement>("hash").value = saved.hash;
}
function discover(name: string, value: Provider) {
  if ([...providers.values()].includes(value)) return;
  providers.set(name, value);
  const option = document.createElement("option");
  option.value = name;
  option.textContent = name;
  wallet.append(option);
  render();
}
window.addEventListener("eip6963:announceProvider", ((
  event: CustomEvent<{
    info: { name: string; uuid: string };
    provider: Provider;
  }>
) =>
  discover(
    event.detail.info.name + " · " + event.detail.info.uuid.slice(0, 6),
    event.detail.provider
  )) as EventListener);
window.dispatchEvent(new Event("eip6963:requestProvider"));
const injected = (window as unknown as { ethereum?: Provider }).ethereum;
if (injected) discover("Browser wallet", injected);
async function request(path: string, body?: unknown) {
  const response = await fetch(path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        }
      : {})
  });
  if (!response.ok)
    throw Error(
      "The deployment service is unavailable. Keep any submitted transaction hash and check again."
    );
  return response.json();
}
async function refresh() {
  if (!plan) return;
  observation = (await request(
    `./status${saved.hash ? `?hash=${saved.hash}` : ""}`
  )) as Observation;
  if (observation.packageHash !== PACKAGE_SHA256)
    throw Error("Deployment service package changed. Do not sign.");
  status.textContent =
    saved.intent && !saved.hash
      ? "A wallet submission was interrupted. Recover its transaction hash below before any further deployment."
      : observation.message;
  if (observation.state === "indexed")
    status.textContent += ` Indexed through Base block ${observation.indexedBlock}.`;
  render();
}
async function run(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  error.textContent = "";
  render();
  try {
    await action();
  } catch (reason) {
    error.textContent =
      reason instanceof Error
        ? reason.message.split("\n")[0].slice(0, 250)
        : "Operation failed. Check your saved transaction before retrying.";
  } finally {
    busy = false;
    render();
  }
}
connect.onclick = () =>
  void run(async () => {
    provider = providers.get(wallet.value);
    if (!provider) throw Error("Choose a wallet.");
    const accounts = (await provider.request({
      method: "eth_requestAccounts"
    })) as string[];
    account = accounts[0] ?? "";
    provider.on?.("accountsChanged", () => {
      account = "";
      render();
    });
    provider.on?.("chainChanged", () => {
      observation = undefined;
      render();
    });
    if (account.toLowerCase() !== plan.config.admin.toLowerCase())
      throw Error("Select the required arena admin wallet shown above.");
    await refresh();
  });
send.onclick = () =>
  void run(async () => {
    if (!provider || saved.hash || saved.intent)
      throw Error("Recover the saved transaction before continuing.");
    await refresh();
    if (
      observation?.state !== "ready" ||
      Date.now() - observation.checkedAt > 30000
    )
      throw Error("Wait for a fresh indexed deployment check.");
    const accounts = (await provider.request({
      method: "eth_accounts"
    })) as string[];
    if (accounts[0]?.toLowerCase() !== plan.config.admin.toLowerCase())
      throw Error("The connected wallet changed.");
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x2105" }]
    });
    if ((await provider.request({ method: "eth_chainId" })) !== "0x2105")
      throw Error("Select Base in your wallet.");
    const finalAccounts = (await provider.request({
      method: "eth_accounts"
    })) as string[];
    if (finalAccounts[0]?.toLowerCase() !== plan.config.admin.toLowerCase())
      throw Error("The connected wallet changed.");
    await refresh();
    if (observation?.state !== "ready")
      throw Error("Deployment prerequisites changed. Check again.");
    saved = { intent: true };
    save();
    status.textContent =
      "Review the contract deployment in your wallet. One transaction creates both contracts.";
    try {
      const t = plan.transaction;
      const hash = await provider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: t.from,
            data: t.data,
            value: "0x0",
            nonce: "0x" + t.nonce.toString(16),
            gas: "0x" + BigInt(t.gas).toString(16),
            chainId: "0x2105"
          }
        ]
      });
      if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash))
        throw Error("Wallet returned no transaction hash. Recover it below.");
      saved = { hash: hash.toLowerCase() };
      save();
    } catch (reason) {
      if ((reason as { code?: number }).code === 4001) {
        saved = {};
        save();
      }
      throw reason;
    }
    await request("./track", { hash: saved.hash });
    await refresh();
  });
recover.onclick = () =>
  void run(async () => {
    const hash = element<HTMLInputElement>("hash").value.trim().toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(hash))
      throw Error("Paste the deployment transaction hash from your wallet.");
    saved = { hash };
    save();
    await request("./track", { hash });
    await refresh();
  });
void run(async () => {
  const response = await fetch("./deployment.json", { cache: "no-store" });
  if (!response.ok) throw Error("Deployment package unavailable.");
  const bytes = await response.arrayBuffer();
  const digest = [
    ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  if (digest !== PACKAGE_SHA256)
    throw Error("Deployment package fingerprint changed. Do not sign.");
  plan = JSON.parse(new TextDecoder().decode(bytes));
  element("admin").textContent = plan.config.admin;
  element("addresses").textContent =
    `Arena: ${plan.addresses.arena}\nComic collection: ${plan.addresses.comics}`;
  if (saved.hash) await request("./track", { hash: saved.hash });
  await refresh();
});
setInterval(() => {
  if (!busy)
    void refresh().catch(() => {
      observation = undefined;
      status.textContent =
        "Indexer check unavailable. Your saved transaction is retained.";
      render();
    });
}, 5000);
