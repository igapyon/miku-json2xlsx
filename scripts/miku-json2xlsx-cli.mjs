#!/usr/bin/env node
import { runCliMain } from "../dist/cli.js";

process.exitCode = await runCliMain(process.argv.slice(2));
