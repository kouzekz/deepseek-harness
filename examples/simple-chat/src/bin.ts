#!/usr/bin/env node
/**
 * Boot the standalone simple-chat HTTP app from this leaf's cordis.yml.
 * @module simple-chat/bin
 */

import { fileURLToPath } from 'node:url'
import { boot, installFailLoud, loadLayeredEnv } from '@deepseek-ai/dsh-app-boot'

const NAME = 'simple-chat'
const CONFIG = fileURLToPath(new URL('../cordis.yml', import.meta.url))

installFailLoud(NAME)
loadLayeredEnv(NAME)
await boot(NAME, CONFIG)
process.stdout.write('simple-chat: http://127.0.0.1:3081/\n')
