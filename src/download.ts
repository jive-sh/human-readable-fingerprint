import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { mkdirSync, existsSync } from "fs";
import { $ } from "bun";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "data");
mkdirSync(dataDir, { recursive: true });

const WORDNET_VERSION = "3.0";
const WORDNET_URL = `https://wordnetcode.princeton.edu/${WORDNET_VERSION}/WordNet-${WORDNET_VERSION}.tar.gz`;

// https://wordlist.aspell.net/dicts/
const HUNSPELL_VERSION = "2026.02.25";
const HUNSPELL_URL = `https://downloads.sourceforge.net/wordlist/hunspell-en_US-large-${HUNSPELL_VERSION}.zip`;

// https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words
const LDNOOBW_URL =
  "https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en";

async function downloadWordNet() {
  const dest = join(dataDir, `WordNet-${WORDNET_VERSION}`);
  if (existsSync(dest)) {
    console.log(`WordNet ${WORDNET_VERSION}: already present, skipping`);
    return;
  }
  console.log(`Downloading WordNet ${WORDNET_VERSION} from Princeton...`);
  const tarPath = join(dataDir, `WordNet-${WORDNET_VERSION}.tar.gz`);
  const res = await fetch(WORDNET_URL);
  if (!res.ok)
    throw new Error(`WordNet download failed: ${res.status} ${res.statusText}`);
  await Bun.write(tarPath, res);
  await $`tar -xzf ${tarPath} -C ${dataDir}`;
  await $`rm ${tarPath}`;
  console.log(`WordNet ${WORDNET_VERSION}: extracted to data/WordNet-${WORDNET_VERSION}/`);
}

async function downloadHunspell() {
  const dest = join(dataDir, "hunspell");
  if (existsSync(dest)) {
    console.log("Hunspell en_US-large: already present, skipping");
    return;
  }
  console.log(`Downloading Hunspell en_US-large ${HUNSPELL_VERSION}...`);
  const zipPath = join(dataDir, "hunspell.zip");
  const res = await fetch(HUNSPELL_URL);
  if (!res.ok)
    throw new Error(`Hunspell download failed: ${res.status} ${res.statusText}`);
  await Bun.write(zipPath, res);
  mkdirSync(dest, { recursive: true });
  await $`unzip -q ${zipPath} -d ${dest}`;
  await $`rm ${zipPath}`;
  console.log("Hunspell en_US-large: extracted to data/hunspell/");
}

async function downloadBadWords() {
  const dest = join(dataDir, "badwords-en.txt");
  if (existsSync(dest)) {
    console.log("LDNOOBW bad words: already present, skipping");
    return;
  }
  console.log("Downloading LDNOOBW bad words list...");
  const res = await fetch(LDNOOBW_URL);
  if (!res.ok)
    throw new Error(`LDNOOBW download failed: ${res.status} ${res.statusText}`);
  await Bun.write(dest, res);
  console.log("LDNOOBW bad words: saved to data/badwords-en.txt");
}

await downloadWordNet();
await downloadHunspell();
await downloadBadWords();
console.log("\nAll data sources ready in data/");
