export class RegistryError extends Error {
  constructor(code, message, exitCode, details) {
    super(message);
    this.name = 'RegistryError';
    this.code = code;
    this.exitCode = exitCode;
    this.details = details;
  }
}

export const usage = (message, details) => new RegistryError('VGPU-REGISTRY-USAGE', message, 2, details);
export const notFound = (message, details) =>
  new RegistryError('VGPU-REGISTRY-NOT-FOUND', message, 3, details);
export const integrity = (message) => new RegistryError('VGPU-REGISTRY-INTEGRITY', message, 5);

export function asRegistryError(error) {
  if (error instanceof RegistryError) return error;
  if (error?.code?.startsWith('VGPU-EXAMPLES-')) {
    return new RegistryError(
      error.code.replace('VGPU-EXAMPLES-', 'VGPU-REGISTRY-'),
      error.message,
      error.exitCode,
      error.details
    );
  }
  return new RegistryError(
    'VGPU-REGISTRY-FILESYSTEM',
    error instanceof Error ? error.message : String(error),
    7
  );
}

export function errorResult(error) {
  const { code, message, exitCode, details } = asRegistryError(error);
  return { code: exitCode, stderr: `${JSON.stringify({ error: { code, message, details } })}\n` };
}
