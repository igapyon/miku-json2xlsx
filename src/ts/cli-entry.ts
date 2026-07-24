import { runCliMain } from "./cli.ts";

process.exitCode = await runCliMain(process.argv.slice(2));
