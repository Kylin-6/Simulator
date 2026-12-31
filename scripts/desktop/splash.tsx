import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Wordmark} from '../../frontend/src/player/Identity';
import {readFileSync} from 'node:fs';
import {version} from '../../package.json';

process.stdout.write(readFileSync('scripts/desktop/start.html','utf8')
  .replace('<!--wordmark-->',renderToStaticMarkup(<Wordmark/>))
  .replace('<!--version-->',version));
