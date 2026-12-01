// Downloads a session's transcript (menus plan MN5): the header's Export item and the
// `omnigent.session.export` command run the same download.
import { triggerBrowserDownload } from "@/hooks/useFileContent";
import { exportSessionTranscript } from "@/lib/sessionsApi";

/** Fetches the session's JSONL transcript and saves it; rejects when the fetch fails. */
export async function downloadSessionTranscript(sessionId: string): Promise<void> {
  const jsonl = await exportSessionTranscript(sessionId);
  triggerBrowserDownload(new Blob([jsonl], { type: "application/jsonl" }), `${sessionId}.jsonl`);
}
