#!/usr/bin/env node
import { InstagramExtractor } from "./index";

function printHelp() {
  console.log(`Usage: instagram-data-extractor extract <shortcode> [--doc-id <id>]\n\nCommands:\n  extract <shortcode>   Extract Instagram post data for the given shortcode\n  help                 Show this help message\n\nOptions:\n  --doc-id <id>        Override the persisted-query id (also readable from IG_DOC_ID)\n`);
}

async function main() {
  const [,, command, ...rest] = process.argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    printHelp();
    process.exit(0);
  }

  const docIdIndex = rest.indexOf("--doc-id");
  const docId = docIdIndex === -1 ? undefined : rest[docIdIndex + 1];
  const docIdValueIndex = docIdIndex === -1 ? -1 : docIdIndex + 1;
  const shortcode = rest.find((arg, i) => !arg.startsWith("--") && i !== docIdValueIndex);

  if (command === "extract" && shortcode) {
    try {
      const data = await InstagramExtractor.extractPost(shortcode, docId ? { docId } : undefined);
      console.log(JSON.stringify(data, null, 2));
    } catch (err) {
      console.error("Error extracting post:", err instanceof Error ? err.message : err);
      process.exit(1);
    }
  } else {
    printHelp();
    process.exit(1);
  }
}

main();
