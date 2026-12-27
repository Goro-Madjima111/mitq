// Editor support for MITQ modules. After `name.` the editor offers the
// functions declared in the imported module: a file next to the script first,
// then the installed package in MITQ_HOME. Ctrl+click on a function opens its
// declaration, in the module file or in the current one. The helpers below
// avoid the vscode API so they can be checked with plain Node.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const WEBVIEW = [
  { name: 'html', params: ['title', 'html', 'width', 'height'] },
  { name: 'file', params: ['title', 'path', 'width', 'height'] },
  { name: 'url', params: ['title', 'url', 'width', 'height'] },
  { name: 'bind', params: ['name', 'handler'] },
  { name: 'emit', params: ['event', 'value'] }
];

// Replaces comments and string contents with spaces, keeping every offset.
function codeOnly(source) {
  const out = [];
  const blank = (from, to) => {
    for (let k = from; k < to; k++) out.push(source[k] === '\n' ? '\n' : ' ');
  };
  let i = 0;
  while (i < source.length) {
    const c = source[i], next = source[i + 1];
    if (c === '/' && next === '/') {
      let j = i;
      while (j < source.length && source[j] !== '\n') j++;
      blank(i, j);
      i = j;
    } else if (c === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      const j = close < 0 ? source.length : close + 2;
      blank(i, j);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== '"' && source[j] !== '\n') {
        if (source[j] === '\\') j++;
        j++;
      }
      const end = j < source.length && source[j] === '"' ? j + 1 : j;
      blank(i, end);
      i = end;
    } else {
      out.push(c);
      i++;
    }
  }
  return out.join('');
}

// Names imported at the top level, as the interpreter requires.
function importedModules(source) {
  const names = new Set();
  let depth = 0;
  for (const m of codeOnly(source).matchAll(/[{}]|\bimport\s+([a-z_][a-z_0-9]*)\b/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) names.add(m[1]);
  }
  return names;
}

// Declarations `fn name(params)` of a module file.
function moduleFunctions(source) {
  const functions = [];
  const pattern = /\bfn\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*\(([^)]*)\)/gu;
  for (const m of codeOnly(source).matchAll(pattern)) {
    const params = m[2]
      .split(',')
      .map(p => p.trim())
      .filter(p => /[\p{L}\p{Nd}_]/u.test(p));
    functions.push({ name: m[1], params });
  }
  return functions;
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// The local file wins over the installed package; webview is always native.
function moduleFile(name, scriptDir) {
  if (name !== 'webview' && scriptDir) {
    const local = path.join(scriptDir, name + '.mtq');
    if (isFile(local)) return local;
  }
  const home = process.env.MITQ_HOME || path.join(os.homedir(), '.mitq');
  const installed = path.join(home, name + '.mtq');
  return isFile(installed) ? installed : null;
}

function snippet(name, params) {
  const args = params.map((p, i) => '${' + (i + 1) + ':' + p + '}').join(', ');
  return name + '(' + args + ')$0';
}

// Position of the declaration `fn name(` in a source text.
function definitionPosition(source, name) {
  const pattern = /\bfn\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*\(/gu;
  for (const m of codeOnly(source).matchAll(pattern)) {
    if (m[1] !== name) continue;
    const offset = m.index + m[0].indexOf(name);
    const before = source.slice(0, offset);
    return {
      line: before.split('\n').length - 1,
      character: offset - (before.lastIndexOf('\n') + 1)
    };
  }
  return null;
}

function activate(context) {
  const vscode = require('vscode');
  const provider = {
    provideCompletionItems(document, position) {
      const before = document
        .lineAt(position.line)
        .text.slice(0, position.character);
      const member = /(?:^|[^\p{L}\p{Nd}_])([\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*[\p{L}\p{Nd}_]*$/u.exec(before);
      if (!member) return undefined;
      const name = member[1];
      if (!importedModules(document.getText()).has(name)) return undefined;
      let functions, origin;
      if (name === 'webview') {
        functions = WEBVIEW;
        origin = 'webview 1.0.0';
      } else {
        const dir = document.uri.scheme === 'file'
          ? path.dirname(document.uri.fsPath)
          : null;
        const file = moduleFile(name, dir);
        if (!file) return undefined;
        let source;
        try {
          source = fs.readFileSync(file, 'utf8');
        } catch {
          return undefined;
        }
        functions = moduleFunctions(source);
        origin = path.basename(file);
      }
      return functions.map(f => {
        const item = new vscode.CompletionItem(
          f.name,
          vscode.CompletionItemKind.Function
        );
        item.detail = f.name + '(' + f.params.join(', ') + ') — ' + origin;
        item.insertText = new vscode.SnippetString(snippet(f.name, f.params));
        return item;
      });
    }
  };
  // Ctrl+click: `module.func` opens the module file, a plain name stays here.
  const definitions = {
    provideDefinition(document, position) {
      const word = document.getWordRangeAtPosition(position, /[\p{L}\p{Nd}_]+/u);
      if (!word) return undefined;
      const name = document.getText(word);
      const before = document
        .lineAt(position.line)
        .text.slice(0, word.start.character);
      const member = /(?:^|[^\p{L}\p{Nd}_])([\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*$/u.exec(before);
      let source, uri;
      if (member) {
        const moduleName = member[1];
        if (moduleName === 'webview') return undefined;
        if (!importedModules(document.getText()).has(moduleName)) return undefined;
        const dir = document.uri.scheme === 'file'
          ? path.dirname(document.uri.fsPath)
          : null;
        const file = moduleFile(moduleName, dir);
        if (!file) return undefined;
        try {
          source = fs.readFileSync(file, 'utf8');
        } catch {
          return undefined;
        }
        uri = vscode.Uri.file(file);
      } else {
        source = document.getText();
        uri = document.uri;
      }
      const at = definitionPosition(source, name);
      if (!at) return undefined;
      return new vscode.Location(uri, new vscode.Position(at.line, at.character));
    }
  };
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      { language: 'mitq' },
      provider,
      '.'
    )
  );
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider({ language: 'mitq' }, definitions)
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  codeOnly,
  importedModules,
  moduleFunctions,
  moduleFile,
  snippet,
  definitionPosition
};
