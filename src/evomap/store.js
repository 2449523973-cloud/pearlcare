import fs from 'node:fs/promises';
import path from 'node:path';

async function appendJsonl(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.appendFile(file, `${JSON.stringify(value)}\n`, 'utf8');
}

export class EvolutionStore {
  constructor(cwd) { this.cwd = cwd; }
  turnPath(id) { return path.join(this.cwd, 'memory', 'turns', `${id}.json`); }

  async saveTurn(turn) {
    const file = this.turnPath(turn.id);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(turn, null, 2), 'utf8');
  }

  async getTurn(id) { return JSON.parse(await fs.readFile(this.turnPath(id), 'utf8')); }

  async saveBundle({ gene, capsule, event }) {
    const root = path.join(this.cwd, 'assets', 'gep');
    await appendJsonl(path.join(root, 'genes.jsonl'), gene);
    await appendJsonl(path.join(root, 'capsules.jsonl'), capsule);
    await appendJsonl(path.join(root, 'events.jsonl'), event);
    await appendJsonl(path.join(this.cwd, 'memory', 'memory_graph.jsonl'), {
      timestamp: new Date().toISOString(), type: 'pearlcare_feedback', event_id: event.asset_id,
      gene_id: gene.asset_id, capsule_id: capsule.asset_id, outcome: event.outcome,
    });
  }

  async recallLocal(signals, limit = 3) {
    try {
      const text = await fs.readFile(path.join(this.cwd, 'assets', 'gep', 'capsules.jsonl'), 'utf8');
      const wanted = new Set(signals);
      return text.trim().split('\n').filter(Boolean).map(JSON.parse)
        .map((asset) => ({ asset, score: (asset.trigger || []).filter((s) => wanted.has(s)).length }))
        .filter((x) => x.score > 0 && x.asset.outcome?.status === 'success')
        .sort((a, b) => b.score - a.score || b.asset.confidence - a.asset.confidence)
        .slice(0, limit).map((x) => x.asset);
    } catch { return []; }
  }
}
