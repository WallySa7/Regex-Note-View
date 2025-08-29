import { App, PluginSettingTab, Setting, Modal } from "obsidian";
import RegexNotePlugin from "../main";

export interface RegexTab {
    title: string;
    regex: string;
    renderMarkdown: boolean;
    contextLines: number;
    getFullParagraph: boolean;
    renderOptions: {
        headings: boolean;
        lists: boolean;
        tables: boolean;
        quotes: boolean;
        code: boolean;
        math: boolean;
        footnotes: boolean;
        marks: boolean;
        underlines: boolean;
    };
}

export interface PluginSettings {
    tabs: RegexTab[];
    autoRefresh: boolean;
    debounceTime: number;
    presetPatterns: { name: string; pattern: string, example: string }[];
}

export const DEFAULT_SETTINGS: PluginSettings = {
    tabs: [{
        title: "New Tab",
        regex: "",
        renderMarkdown: true,
        contextLines: 0,
        getFullParagraph: false,
        renderOptions: {
            headings: false,
            lists: false,
            tables: false,
            quotes: false,
            code: false,
            math: false,
            footnotes: false,
            marks: false,
            underlines: false
        }
    }],
    autoRefresh: true,
    debounceTime: 200,
    presetPatterns: [
        { name: "الآيات", pattern: "(?<!\\()\\(\\s[^\\s()]+(?:\\s[^\\s()]+)*\\s\\)(?!\\))", example: "( يَا أَيُّهَا الَّذِينَ آمَنُوا كُتِبَ عَلَيْكُمُ الصِّيَامُ )" },
        { name: "الأحاديث", pattern: "(?<!\\()\\(\\(\\s[^\\s()]+(?:\\s[^\\s()]+)*\\s\\)\\)(?!\\))", example: "(( مَن تَرَكَ صَلَاةَ العَصْرِ فقَدْ حَبِطَ عَمَلُهُ ))" },
        { name: "التعاريف", pattern: "«([^»]+)»:", example: "«الفور»: إيقاع الفعل في أوَّل أزمنة الإمكان" },
        { name: "النقص", pattern: "^.*(?<!\\.)\\.\\.\\.(?!\\.).*$", example: "اقتضاء الكف عن الفعل..." },
    ]
};

export class RegexTesterModal extends Modal {
    private testText = "";
    public regexPattern = "";

    constructor(private plugin: RegexNotePlugin) {
        super(plugin.app);
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: "Regex Tester" });

        new Setting(contentEl)
            .setName("Test Text")
            .setDesc("Enter text to test your regex against")
            .addTextArea(text => {
                text.setPlaceholder("Enter text to test...")
                    .setValue(this.testText)
                    .onChange(value => {
                        this.testText = value;
                        this.updateResults();
                    });
                text.inputEl.rows = 5;
                text.inputEl.style.width = "100%";
            });

        new Setting(contentEl)
            .setName("Regex Pattern")
            .setDesc("Enter your regular expression")
            .addText(text => text
                .setPlaceholder("Enter regex pattern...")
                .setValue(this.regexPattern)
                .onChange(value => {
                    this.regexPattern = value;
                    this.updateResults();
                })
            );

        const resultsEl = contentEl.createDiv("regex-test-results");
        resultsEl.createEl("h3", { text: "Matches" });
        this.updateResults();
    }

    private updateResults(): void {
        const matchesContainer = this.contentEl.querySelector(".regex-test-matches") || 
            this.contentEl.createDiv("regex-test-matches");
        matchesContainer.empty();

        if (!this.testText || !this.regexPattern) {
            matchesContainer.createEl("div", { 
                text: "Enter both text and a regex pattern to test",
                cls: "regex-test-empty"
            });
            return;
        }

        try {
            const regex = new RegExp(this.regexPattern, "gm");
            const matches = [...this.testText.matchAll(regex)];

            if (matches.length === 0) {
                matchesContainer.createEl("div", { 
                    text: "No matches found",
                    cls: "regex-test-info"
                });
                return;
            }

            matches.forEach((match, i) => {
                const matchEl = matchesContainer.createDiv("regex-test-match");
                matchEl.createEl("div", {
                    text: `Match ${i + 1}: ${match[0]}`,
                    cls: "regex-test-match-text"
                });

                if (match.groups) {
                    const groupsEl = matchEl.createDiv("regex-test-groups");
                    Object.entries(match.groups).forEach(([name, value]) => {
                        groupsEl.createEl("div", {
                            text: `${name}: ${value}`,
                            cls: "regex-test-group"
                        });
                    });
                }

                matchEl.createEl("div", {
                    text: `Index: ${match.index}, Length: ${match[0].length}`,
                    cls: "regex-test-meta"
                });
            });
        } catch (e) {
            matchesContainer.createEl("div", { 
                text: `Invalid regex: ${(e as Error).message}`,
                cls: "regex-test-error"
            });
        }
    }

    onClose(): void {
        this.contentEl.empty();
    }
}

export class RegexNoteSettingTab extends PluginSettingTab {
    constructor(app: App, private plugin: RegexNotePlugin) {
        super(app, plugin);
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        
        containerEl.createEl("h3", { text: "Regex Note Settings" });

        this.renderTabsSection();
        this.renderPresetsSection();
        this.renderAddTabButton();
    }

    private renderTabsSection(): void {
        const container = this.containerEl.createDiv("regex-tabs-settings-container");
    
        container.createEl("p", {
            text: "Configure your regex tabs below. Use the arrows to reorder and the settings icon for advanced options.",
            cls: "setting-item-description"
        });
    
        this.plugin.settings.tabs.forEach((tab, index) => {
            const tabSetting = new Setting(container)
                .setClass("regex-tab-setting")
                .setName(`Tab ${index + 1}`)
                .addExtraButton(btn => {
                    btn.setIcon("settings")
                       .setTooltip("Toggle advanced options")
                       .onClick(() => {
                        const content = btn.extraSettingsEl.closest(".setting-item")?.querySelector(".regex-tab-advanced-content") as HTMLElement;
                        if (content) {
                            const isHidden = content.style.display === "none";
                            content.style.display = isHidden ? "block" : "none";
                        }
                    });
                })
                .addExtraButton(btn => {
                    btn.setIcon("arrow-up")
                       .setTooltip("Move up")
                       .onClick(() => this.moveTab(index, 'up'))
                       .setDisabled(index === 0);
                })
                .addExtraButton(btn => {
                    btn.setIcon("arrow-down")
                       .setTooltip("Move down")
                       .onClick(() => this.moveTab(index, 'down'))
                       .setDisabled(index === this.plugin.settings.tabs.length - 1);
                })
                .addText(text => text
                    .setPlaceholder("Tab title")
                    .setValue(tab.title)
                    .onChange(async (value) => {
                        tab.title = value;
                        await this.plugin.saveSettings();
                    })
                )
                .addTextArea(text => text
                    .setPlaceholder("Regex pattern")
                    .setValue(tab.regex)
                    .onChange(async (value) => {
                        tab.regex = value;
                        await this.plugin.saveSettings();
                    })
                );
    
            const advancedContent = tabSetting.settingEl.createDiv("regex-tab-advanced-content");
            advancedContent.style.display = "none";

            new Setting(advancedContent)
                .setName("Get full paragraph")
                .setDesc("Show the entire paragraph containing the match")
                .addToggle(toggle => toggle
                    .setValue(tab.getFullParagraph)
                    .onChange(async (value) => {
                        tab.getFullParagraph = value;
                        await this.plugin.saveSettings();
                    })
                );
        

            new Setting(advancedContent)
                .setName("Context lines")
                .setDesc("Number of lines to show around each match (0 for no context)")
                .addSlider(slider => slider
                    .setLimits(0, 5, 1)
                    .setValue(tab.contextLines)
                    .setDynamicTooltip()
                    .onChange(async (value) => {
                        tab.contextLines = value;
                        await this.plugin.saveSettings();
                    })
                );


                new Setting(advancedContent)
                .setName("Render as Markdown")
                .setDesc("Format matches as Markdown (otherwise plain text)")
                .addToggle(toggle => toggle
                    .setValue(tab.renderMarkdown)
                    .onChange(async (value) => {
                        tab.renderMarkdown = value;
                        await this.plugin.saveSettings();
                        // Toggle visibility of render options
                        this.toggleRenderOptionsVisibility(advancedContent, value);
                    })
                );


                const renderOptionsContainer = advancedContent.createDiv("regex-render-options-container");
                if (!tab.renderMarkdown) {
                    renderOptionsContainer.style.display = "none";
                }

            // Render Options Section
            new Setting(renderOptionsContainer)
                .setName("Render Options")
                .setHeading();


            const renderOptionsInsdieContainer = renderOptionsContainer.createDiv("regex-render-option-containerInside");

            // Headings
            const headingOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(headingOption)
                .setName("Headings")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.headings)
                    .onChange(async (value) => {
                        tab.renderOptions.headings = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Lists
            const listOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(listOption)
                .setName("Lists")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.lists)
                    .onChange(async (value) => {
                        tab.renderOptions.lists = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Tables
            const tableOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(tableOption)
                .setName("Tables")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.tables)
                    .onChange(async (value) => {
                        tab.renderOptions.tables = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Blockquotes
            const quoteOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(quoteOption)
                .setName("Blockquotes")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.quotes)
                    .onChange(async (value) => {
                        tab.renderOptions.quotes = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Code blocks
            const codeOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(codeOption)
                .setName("Code blocks")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.code)
                    .onChange(async (value) => {
                        tab.renderOptions.code = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Math blocks
            const mathOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(mathOption)
                .setName("Math blocks")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.math)
                    .onChange(async (value) => {
                        tab.renderOptions.math = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Footnotes
            const footnoteOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(footnoteOption)
                .setName("Footnotes")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.footnotes)
                    .onChange(async (value) => {
                        tab.renderOptions.footnotes = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Highlight (mark)
            const markOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(markOption)
                .setName("Highlight")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.marks)
                    .onChange(async (value) => {
                        tab.renderOptions.marks = value;
                        await this.plugin.saveSettings();
                    })
                );

            // Underlines
            const underlineOption = renderOptionsInsdieContainer.createDiv("regex-render-option");
            new Setting(underlineOption)
                .setName("Underlines")
                .addToggle(toggle => toggle
                    .setValue(tab.renderOptions.underlines)
                    .onChange(async (value) => {
                        tab.renderOptions.underlines = value;
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(advancedContent)
                .addButton(btn => btn
                    .setButtonText("Test Regex")
                    .onClick(() => {
                        const modal = new RegexTesterModal(this.plugin);
                        modal.regexPattern = tab.regex;
                        modal.open();
                    })
                )
                .addButton(btn => btn
                    .setButtonText("Remove Tab")
                    .setWarning()
                    .onClick(async () => {
                        this.plugin.settings.tabs.splice(index, 1);
                        await this.plugin.saveSettings();
                        this.display();
                    })
                );
        });
    }

    private toggleRenderOptionsVisibility(container: HTMLElement, isVisible: boolean): void {
        const renderOptionsContainer = container.querySelector(".regex-render-options-container");
        if (renderOptionsContainer) {
            if (renderOptionsContainer instanceof HTMLElement) {
                renderOptionsContainer.style.display = isVisible ? "block" : "none";
            }
        }
    }

    private async moveTab(index: number, direction: 'up'|'down') {
        const newIndex = direction === 'up' ? index - 1 : index + 1;
        
        const tabs = [...this.plugin.settings.tabs];
        [tabs[index], tabs[newIndex]] = [tabs[newIndex], tabs[index]];
        this.plugin.settings.tabs = tabs;
        
        await this.plugin.saveSettings();
        this.display();
    }

    private renderPresetsSection(): void {
        const container = this.containerEl.createDiv("presets-section");
        container.createEl("h3", { text: "Preset Patterns" });
        container.createEl("p", {
            text: "Click a pattern to apply it to a tab",
            cls: "setting-item-description"
        });

        const presetsContainer = container.createDiv("preset-patterns-container");
        this.plugin.settings.presetPatterns.forEach((preset) => {
            const presetEl = presetsContainer.createDiv("preset-pattern");
            presetEl.createEl("div", { text: preset.name, cls: "preset-name" });
            presetEl.createEl("div", { text: preset.pattern, cls: "preset-pattern-value" });
            presetEl.createEl("div", { text: preset.example, cls: "preset-pattern-example" });
            presetEl.onclick = () => new PresetPatternModal(this.plugin, preset.name, preset.pattern, () => this.display()).open();
        });
    }

    private renderAddTabButton(): void {
        new Setting(this.containerEl)
            .addButton(btn => btn
                .setButtonText("Add New Tab")
                .setCta()
                .onClick(async () => {
                    this.plugin.settings.tabs.push({
                        title: `Tab ${this.plugin.settings.tabs.length + 1}`,
                        regex: "",
                        renderMarkdown: true,
                        contextLines: 0,
                        getFullParagraph: false,
                        renderOptions: {
                            headings: false,
                            lists: false,
                            tables: false,
                            quotes: false,
                            code: false,
                            math: false,
                            footnotes: false,
                            marks: false,
                            underlines: false
                        }
                    });
                    await this.plugin.saveSettings();
                    this.display();
                })
            );
    }
}

class PresetPatternModal extends Modal {
    private selectedTabIndex = 0;

    constructor(
        private plugin: RegexNotePlugin,
        private name: string,
        private pattern: string,
        private onApply: () => void
    ) {
        super(plugin.app);
    }

    onOpen(): void {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: "Apply Preset Pattern" });

        contentEl.createEl("div", {
            text: `Pattern: ${this.pattern}`,
            cls: "preset-pattern-display"
        });

        if (!this.plugin.settings.tabs.length) {
            contentEl.createEl("div", {
                text: "No tabs available. Please create a tab first.",
                cls: "preset-error"
            });
            return;
        }

        new Setting(contentEl)
            .setName("Select Tab")
            .setDesc("Choose which tab to apply this pattern to")
            .addDropdown(dropdown => {
                this.plugin.settings.tabs.forEach((tab, index) => {
                    dropdown.addOption(index.toString(), tab.title);
                });
                dropdown.setValue(this.selectedTabIndex.toString());
                dropdown.onChange(value => {
                    this.selectedTabIndex = parseInt(value);
                });
            });

        new Setting(contentEl)
            .addButton(btn => btn
                .setButtonText("Apply")
                .setCta()
                .onClick(async () => {
                    const tab = this.plugin.settings.tabs[this.selectedTabIndex];
                    tab.title = this.name;
                    tab.regex = this.pattern;
                    await this.plugin.saveSettings();
                    this.onApply();
                    this.close();
                })
            );
    }

    onClose(): void {
        this.contentEl.empty();
    }
}