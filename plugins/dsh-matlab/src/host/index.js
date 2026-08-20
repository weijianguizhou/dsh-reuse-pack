/**
 * dsh-matlab — Host half.
 *
 * Registers the `matlab.run` tool: write the model-supplied MATLAB code to a
 * temp script under the session workspace, execute it with `matlab -batch`
 * (via the host subprocess seam), capture stdout/stderr, and save every open
 * figure to PNG. The tool requires explicit approval before it runs, since
 * MATLAB executes arbitrary code on the host machine.
 *
 * Dependency-free by design: the tool definition is a plain object (the shape
 * `ctx.tools.register` accepts) and errors are plain `Error` subclasses with a
 * `code`, so the plugin installs anywhere without a build or node_modules.
 */
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';

export const name = 'dsh-matlab';

export const inject = ['tools', 'subprocess', 'systemPrompt'];

const WIN_SEP = /\\/g;

function toMatlabPath(p) {
  return p.replace(WIN_SEP, '/');
}

/** A tool failure the pipeline can surface by code (like the built-in HarnessError). */
class MatlabError extends Error {
  constructor(message, code, options) {
    super(message, options);
    this.name = 'MatlabError';
    this.code = code;
  }
}

/** Convert the compact parameter spec to the JSON-schema form the registry expects. */
function specToJsonSchema(spec) {
  const properties = {};
  const required = [];
  for (const [key, def] of Object.entries(spec)) {
    const { required: isRequired, ...rest } = def;
    properties[key] = rest;
    if (isRequired) required.push(key);
  }
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) };
}

/** Render a matlab.run result for the model: stdout, stderr, and figure list. */
function renderOutput(value) {
  const parts = [];
  if (value.stdout.trim().length > 0) parts.push(value.stdout.trimEnd());
  if (value.stderr.trim().length > 0) parts.push(`[stderr]\n${value.stderr.trimEnd()}`);
  if (value.figures.length > 0) parts.push(`[figures] ${value.figures.join(', ')}`);
  return parts.length === 0 ? '(no output)' : parts.join('\n\n');
}

function resolveWorkdir(exec, args, cfg) {
  if (args.workdir !== undefined) {
    const base = exec.agent?.session.header.cwd ?? process.cwd();
    return resolve(base, args.workdir);
  }
  return cfg.runDir ?? exec.agent?.session.header.cwd ?? process.cwd();
}

/**
 * Register the `matlab.run` tool. Registrations are effects scoped to this
 * plugin; the pre-execute hook asks for approval when `requireApproval` is on.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} [config]
 */
export async function apply(ctx, config = {}) {
  const cfg = {
    matlabPath: config.matlabPath ?? 'D:\\Program Files\\MATLAB 2025\\bin\\matlab.exe',
    timeoutMs: config.timeoutMs ?? 120000,
    graceMs: config.graceMs ?? 5000,
    stdoutMaxBytes: config.stdoutMaxBytes ?? 1000000,
    stderrMaxBytes: config.stderrMaxBytes ?? 256000,
    requireApproval: config.requireApproval ?? true,
    runDir: config.runDir,
  };

  ctx.systemPrompt.section({
    name: 'tool:matlab',
    order: 120,
    text: 'Use the matlab.run tool to execute MATLAB code, e.g. for numerical analysis, '
      + 'matrix math, or plotting. Pass the code as the `code` argument; any figures it creates '
      + 'are saved to PNG automatically and their paths are returned. Print results with fprintf '
      + 'so the model can read them. The tool requires approval before running.',
  });

  if (cfg.requireApproval) {
    ctx.on('tools/pre-execute', (exec) => {
      if (exec.name === 'matlab.run') {
        return { kind: 'ask', reason: 'Run this MATLAB code on your machine?' };
      }
    }, { prepend: true });
  }

  const tool = {
    name: 'matlab.run',
    description: 'Run MATLAB code with matlab -batch and return the printed output plus any '
      + 'figures saved as PNG. Use fprintf/display to print numeric results. The code runs in the '
      + 'session workspace; figures are written under .dsh-matlab/figures/. Requires approval.',
    parameters: specToJsonSchema({
      code: {
        type: 'string',
        required: true,
        description: 'MATLAB statements to run (one per line; end statements with a semicolon '
          + 'to suppress echo). Use fprintf to print results the model can read.',
      },
      workdir: {
        type: 'string',
        description: 'Directory to run in. Defaults to the session workspace; a relative path '
          + 'resolves against it.',
      },
    }),
    timeoutMs: cfg.timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          stdout: { type: 'string' },
          stderr: { type: 'string' },
          figures: { type: 'array', items: { type: 'string' } },
          exitCode: { type: 'number' },
        },
        required: ['stdout', 'stderr', 'figures', 'exitCode'],
      },
      render: (_args, value) => [{ type: 'text', text: renderOutput(value) }],
    },
    async execute(args, exec) {
      if (exec.signal.aborted) throw new MatlabError('matlab.run was aborted before completion', 'MATLAB_ABORTED');
      if (typeof args.code !== 'string' || args.code.trim().length === 0) {
        throw new MatlabError('matlab.run requires a non-empty string `code` argument', 'MATLAB_BAD_ARGS');
      }

      const workdir = resolveWorkdir(exec, args, cfg);
      const runDir = join(workdir, '.dsh-matlab');
      const figuresDir = join(runDir, 'figures');
      await mkdir(figuresDir, { recursive: true });

      const scriptPath = join(runDir, `dshmatlab_${Date.now()}_${randomBytes(4).toString('hex')}.m`);
      const figureSaveEpilogue = [
        '',
        `dshFigDir = '${toMatlabPath(figuresDir)}';`,
        'figs = findall(groot, "Type", "figure");',
        'for k = 1:numel(figs)',
        '  try',
        '    saveas(figs(k), fullfile(dshFigDir, sprintf("figure_%d.png", k)), "png");',
        '  catch',
        '  end',
        'end',
        'fprintf("[dsh-matlab] saved %d figure(s) to %s\\n", numel(figs), dshFigDir);',
      ].join('\n');
      await writeFile(scriptPath, `${args.code}\n${figureSaveEpilogue}`, 'utf8');

      let handle;
      try {
        handle = ctx.subprocess.spawn({
          argv: [cfg.matlabPath, '-batch', `run('${toMatlabPath(scriptPath)}')`],
          cwd: workdir,
          stdio: {
            stdin: 'ignore',
            stdout: { maxBytes: cfg.stdoutMaxBytes },
            stderr: { maxBytes: cfg.stderrMaxBytes },
          },
          graceMs: cfg.graceMs,
          signal: exec.signal,
        });
      } catch (error) {
        if (exec.signal.aborted) throw new MatlabError('matlab.run was aborted before completion', 'MATLAB_ABORTED');
        throw new MatlabError('matlab.run could not start MATLAB (launch failed)', 'MATLAB_LAUNCH_FAILED', { cause: error });
      }

      let outcome;
      try {
        outcome = await handle.done;
      } catch (error) {
        throw new MatlabError('matlab.run could not start MATLAB (launch failed)', 'MATLAB_LAUNCH_FAILED', { cause: error });
      }

      if (exec.signal.aborted) throw new MatlabError('matlab.run was aborted (tool timeout or caller cancellation)', 'MATLAB_ABORTED');

      const stdout = handle.collected.stdout?.readFrom(0);
      const stderr = handle.collected.stderr?.readFrom(0);
      if (stdout === undefined || stderr === undefined) {
        throw new MatlabError('matlab.run produced no collected output streams', 'MATLAB_RUN_FAILED');
      }
      const stdoutText = stdout.text ?? '';
      const stderrText = stderr.text ?? '';
      const figures = (await readdir(figuresDir))
        .filter((n) => n.endsWith('.png'))
        .sort()
        .map((n) => toMatlabPath(join(figuresDir, n)));

      if (outcome.exitCode !== 0) {
        throw new MatlabError(
          `matlab.run failed (exit ${outcome.exitCode})\n--- stderr ---\n${stderrText || '(empty)'}\n--- stdout ---\n${stdoutText || '(empty)'}`,
          'MATLAB_RUN_FAILED',
        );
      }
      return { stdout: stdoutText, stderr: stderrText, figures, exitCode: outcome.exitCode };
    },
  };

  ctx.tools.register(tool);
}