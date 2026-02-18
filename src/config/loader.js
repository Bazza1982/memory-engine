const fs = require('fs').promises;

function parseScalar(raw) {
  const value = raw.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((p) => parseScalar(p.trim()));
  }
  return value;
}

function parseSimpleYamlBlock(lines) {
  const root = {};
  const stack = [{ indent: -1, obj: root }];

  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/\s+#.*$/, '');
    if (!withoutComment.trim()) continue;

    const indent = withoutComment.match(/^\s*/)[0].length;
    const line = withoutComment.trim();
    const idx = line.indexOf(':');
    if (idx < 0) continue;

    const key = line.slice(0, idx).trim();
    const rest = line.slice(idx + 1).trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1].obj;

    if (!rest) {
      parent[key] = {};
      stack.push({ indent, obj: parent[key] });
    } else {
      parent[key] = parseScalar(rest);
    }
  }

  return root;
}

async function loadMemoryConfig(agentsPath) {
  const raw = await fs.readFile(agentsPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  const start = lines.findIndex((line) => /^\s*MEMORY_ENGINE\s*:/.test(line));
  if (start < 0) return {};

  const block = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i];
    if (i > start && /^\S/.test(line)) break;
    block.push(line);
  }

  const parsed = parseSimpleYamlBlock(block);
  return parsed.MEMORY_ENGINE || {};
}

module.exports = { loadMemoryConfig, parseSimpleYamlBlock };
