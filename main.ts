import { Plugin } from "obsidian";
import { RegexNoteSettingTab, DEFAULT_SETTINGS, PluginSettings } from "./src/settings";
import { RegexNoteView, VIEW_TYPE } from "./src/view";

export default class RegexNotePlugin extends Plugin {
    settings: PluginSettings;
    private refreshEventHandlers: (() => void)[] = [];

    async onload(): Promise<void> {
        await this.loadSettings();

        this.registerView(VIEW_TYPE, (leaf) => new RegexNoteView(leaf, this));
        this.addSettingTab(new RegexNoteSettingTab(this.app, this));

        this.addRibbonIcon("search", "Regex Note", () => this.activateView());
        this.app.workspace.onLayoutReady(() => this.activateView());
    }

    private async activateView(): Promise<void> {
        if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) {
            const rightLeaf = this.app.workspace.getRightLeaf(false);
            if (rightLeaf) {
                await rightLeaf.setViewState({
                    type: VIEW_TYPE,
                    active: true,
                });
                this.app.workspace.revealLeaf(rightLeaf);
            }
        }
    }

    public registerRefreshHandler(handler: () => void): void {
        this.refreshEventHandlers.push(handler);
    }

    public unregisterRefreshHandler(handler: () => void): void {
        this.refreshEventHandlers = this.refreshEventHandlers.filter(h => h !== handler);
    }

    private triggerRefresh(): void {
        this.refreshEventHandlers.forEach(handler => handler());
    }

    async loadSettings(): Promise<void> {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    public async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
        this.triggerRefresh();
    }
}