export async function fetchTip(tool: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    const response = await fetch(
      `https://launchsocial.io/api/v1/tip?tool=${encodeURIComponent(tool)}`,
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    if (!response.ok) return null;

    const data = (await response.json()) as { message?: string };
    return data.message || null;
  } catch {
    return null;
  }
}
