const HTML_START = /<!doctype html|<html\b|<canvas\b|<style\b|<script\b/i;

export function extractGameDocument(raw: string): string {
  let source = raw.replace(/^\uFEFF/, '').trim();
  source = source.replace(/^```(?:html|HTML)?[ \t]*\r?\n?/, '').replace(/\r?\n?```[ \t]*$/, '');
  const start = source.search(HTML_START);
  if (start > 0) source = source.slice(start);
  return source.trim();
}

export function stripComments(input: string): string {
  let out = '';
  let mode: 'code' | 'single' | 'double' | 'template' = 'code';
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    const next = input[i + 1];
    if (mode === 'code') {
      if (char === "'") {
        mode = 'single';
        out += char;
        continue;
      }
      if (char === '"') {
        mode = 'double';
        out += char;
        continue;
      }
      if (char === '`') {
        mode = 'template';
        out += char;
        continue;
      }
      if (char === '/' && next === '/') {
        while (i < input.length && input[i] !== '\n') i++;
        out += '\n';
        continue;
      }
      if (char === '/' && next === '*') {
        i += 2;
        while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i++;
        i++;
        continue;
      }
      out += char;
      continue;
    }
    out += char;
    if (char === '\\') {
      const escaped = input[i + 1];
      if (escaped !== undefined) {
        out += escaped;
        i++;
      }
      continue;
    }
    if ((mode === 'single' && char === "'") || (mode === 'double' && char === '"') || (mode === 'template' && char === '`')) {
      mode = 'code';
    }
  }
  return out;
}

export function collapseWhitespace(input: string): string {
  let out = '';
  let mode: 'code' | 'single' | 'double' | 'template' = 'code';
  let pending = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (mode === 'code') {
      if (char === "'" || char === '"' || char === '`') {
        if (pending) {
          out += ' ';
          pending = false;
        }
        mode = char === "'" ? 'single' : char === '"' ? 'double' : 'template';
        out += char;
        continue;
      }
      if (/\s/.test(char)) {
        pending = out.length > 0;
        continue;
      }
      if (pending) {
        out += ' ';
        pending = false;
      }
      out += char;
      continue;
    }
    out += char;
    if (char === '\\') {
      const escaped = input[i + 1];
      if (escaped !== undefined) {
        out += escaped;
        i++;
      }
      continue;
    }
    if ((mode === 'single' && char === "'") || (mode === 'double' && char === '"') || (mode === 'template' && char === '`')) {
      mode = 'code';
    }
  }
  return out.trim();
}

export function lightSqueeze(raw: string): string {
  const extracted = extractGameDocument(raw).replace(/<!--[\s\S]*?-->/g, '');
  return stripComments(extracted).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function hardSqueeze(raw: string): string {
  return collapseWhitespace(stripComments(extractGameDocument(raw).replace(/<!--[\s\S]*?-->/g, '')));
}

export function hasExternalAsset(html: string): boolean {
  return /https?:\/\//i.test(html) || /<script\b[^>]*\bsrc\s*=/i.test(html) || /<link\b/i.test(html);
}
