import { Notice, type App } from "obsidian";
import { pendingMove, recoverMove } from "../move-recovery";
import { t as tr } from "../i18n";

export async function showRecovery(app: App, silent = false, apply = false) {
  try {
    const receipt = pendingMove(app);
    if (!receipt && silent) return;
    const result = await recoverMove(app, apply);
    const body = createFragment();
    if (receipt) body.createDiv({ text: receipt.source.path + " → " + receipt.target.path });
    const notice = new Notice(body, result === "ready" || result === "conflict" ? 0 : 4000);
    if (result === "ready") {
      notice.messageEl.createEl("button", { text: tr("recover.ready") }).onclick = () => {
        notice.hide();
        if (JSON.stringify(receipt) === JSON.stringify(pendingMove(app))) void showRecovery(app, false, true);
      };
    } else notice.messageEl.createDiv({ text: tr(`recover.${result}`) });
  } catch (error) {
    new Notice(tr("recover.conflict") + " " + String(error));
  }
}
