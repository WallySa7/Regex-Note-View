import { ItemView, WorkspaceLeaf, TFile, MarkdownView, MarkdownRenderer, Notice, Editor } from "obsidian";
import RegexNotePlugin from "../main";
import { normalizeArabic } from "./utils";


export const VIEW_TYPE = "regex-note-view";

export class RegexNoteView extends ItemView {
    private activeTabIndex = 0;
    private debounceTimer: number | null = null;
    private currentFile: TFile | null = null;
    private searchInput: HTMLInputElement | null = null;

    constructor(leaf: WorkspaceLeaf, private plugin: RegexNotePlugin) {
        super(leaf);
    }

    getViewType(): string { return VIEW_TYPE; }
    getDisplayText(): string { return "Regex Matches"; }
    getIcon(): string { return "search"; }

    async onOpen(): Promise<void> {
        if (this.plugin.settings.autoRefresh) {
            this.registerEvent(this.app.workspace.on("file-open", (file) => {
                this.currentFile = file instanceof TFile ? file : null;
                this.debouncedRender();
            }));

            this.registerEvent(this.app.vault.on("modify", (file) => {
                if (this.currentFile?.path === file.path) {
                    this.debouncedRender();
                }
            }));
        }
        
        this.registerDomEvent(document, 'keydown', (evt: KeyboardEvent) => {
            if (evt.ctrlKey && (evt.key === 'ArrowUp' || evt.key === 'ArrowDown')) {
                evt.preventDefault();
                this.activeTabIndex = Math.max(0, Math.min(
                    this.plugin.settings.tabs.length - 1,
                    this.activeTabIndex + (evt.key === 'ArrowUp' ? -1 : 1)
                ));
                this.render();
            }
        });

        this.plugin.registerRefreshHandler(() => this.render());
        this.currentFile = this.app.workspace.getActiveFile();
        await this.render();
    }

    async onClose(): Promise<void> {
        this.plugin.unregisterRefreshHandler(() => this.render());
        await super.onClose();
    }

    private debouncedRender(): void {
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = window.setTimeout(() => this.render(), this.plugin.settings.debounceTime);
    }

    async render(): Promise<void> {
        const container = this.containerEl.children[1];
        container.empty();
        
        const mainContainer = this.contentEl.createDiv('regex-note-container');
        const headerContainer = mainContainer.createDiv('regex-note-header');
        
        if (!this.plugin.settings.tabs.length) {
            headerContainer.createEl("div", {
                text: "No regex tabs configured. Add some in the plugin settings.",
                cls: "regex-note-empty"
            });
            return;
        }

        const file = this.currentFile;
        if (!file) {
            headerContainer.createEl("div", {
                text: "No active note. Open a note to see matches.",
                cls: "regex-note-empty"
            });
            return;
        }

        let content: string;
        try {
            content = await this.app.vault.cachedRead(file);
        } catch (e) {
            headerContainer.createEl("div", {
                text: "Could not read file content.",
                cls: "regex-note-error"
            });
            return;
        }

        this.renderHeader(headerContainer, content);
        this.renderMatches(mainContainer, content);
    }

    private renderHeader(container: HTMLElement, content: string): void {
        const tabs = this.plugin.settings.tabs;
        const tabContainer = container.createDiv("regex-tabs-container");
        
        tabs.forEach((tab, i) => {
            const regex = this.safeRegex(tab.regex);
            const count = regex ? [...content.matchAll(regex)].length : 0;
            const tabEl = tabContainer.createEl("div", {
                cls: `regex-tab ${i === this.activeTabIndex ? "active" : ""}`,
                attr: { "data-tab-index": i.toString() }
            });

            tabEl.createSpan({ text: `${tab.title} (${count})`, cls: "regex-tab-title" });
            tabEl.onclick = () => {
                this.activeTabIndex = i;
                this.render();
            };
        });

        const searchContainer = container.createDiv('regex-search-container');
        this.searchInput = searchContainer.createEl('input', {
            type: 'text',
            placeholder: 'Filter matches...',
            cls: 'regex-search-input',
        });
    }

    private async renderMatches(container: HTMLElement, content: string): Promise<void> {
        const matchesContainer = container.createDiv("regex-matches-container");
        const currentTab = this.plugin.settings.tabs[this.activeTabIndex];
        const regex = this.safeRegex(currentTab.regex);
        
        if (!regex) {
            matchesContainer.createEl("div", {
                text: "Invalid regular expression.",
                cls: "regex-note-error"
            });
            return;
        }

        const matches = [...content.matchAll(regex)];
        if (matches.length === 0) {
            matchesContainer.createEl("div", {
                text: "No matches found.",
                cls: "regex-note-info"
            });
            return;
        }



        
        this.searchInput?.addEventListener('input', () => {
            let query = this.searchInput?.value.toLowerCase() ?? '';
            query = normalizeArabic(query);
            
            // First fade out all elements
            matchesContainer.querySelectorAll('.regex-match').forEach(el => {
                (el as HTMLElement).style.opacity = '0.5';
                (el as HTMLElement).style.transform = 'scale(0.98)';
            });
            
            // Then filter and animate
            setTimeout(() => {
                matchesContainer.querySelectorAll('.regex-match').forEach(el => {
                    const matchEl = el as HTMLElement;
                    let textContent = normalizeArabic(matchEl.textContent ?? '');
                    
                    if (query && !textContent.toLowerCase().includes(query)) {
                        matchEl.style.display = 'none';
                    } else {
                        matchEl.style.display = '';
                        matchEl.style.opacity = '0';
                        matchEl.style.transform = 'scale(0.98)';
                        
                        setTimeout(() => {
                            matchEl.style.opacity = '1';
                            matchEl.style.transform = 'scale(1)';
                        }, 10);
                    }
                });
            }, 150);
        });

        const visibleMatches = matches.slice(0, 100);
        for (const match of visibleMatches) {
            await this.renderMatch(match, content, currentTab, matchesContainer);
        }

        if (matches.length > 100) {
            matchesContainer.createEl("div", {
                text: `Showing 100 of ${matches.length} matches. Refine your search for better results.`,
                cls: "regex-note-info"
            });
        }
    }

    private async renderMatch(
        match: RegExpMatchArray,
        content: string,
        tab: { 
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
        },
        container: HTMLElement
    ): Promise<void> {
        let matchText = match[0];
        const matchStart = match.index || 0;
        const matchLine = this.getLineNumber(content, matchStart);
        const isRTL = this.isRTL(matchText);
        
        const matchEl = container.createDiv({
            cls: `regex-match ${tab.renderMarkdown ? "markdown-rendered" : "plain-text"} ${isRTL ? "rtl-content" : "ltr-content"}`,
            attr: { dir: isRTL ? 'rtl' : 'ltr' }
        });
    
        if (tab.contextLines > 0) {
            const startLine = Math.max(0, matchLine - tab.contextLines);
            const endLine = Math.min(content.split("\n").length - 1, matchLine + tab.contextLines);
            
            if (startLine !== endLine) {
                const context = content.split("\n").slice(startLine, endLine + 1).join('\n');
                if (tab.renderMarkdown) {
                    await this.renderCleanMarkdown(context, matchEl, matchText, tab.renderOptions);
                } else {
                    matchEl.createEl("pre", { text: context, cls: `regex-context ${isRTL ? 'rtl-text' : 'ltr-text'}` });
                }
                return;
            }
        }
    
        if (tab.getFullParagraph) {
            matchText = this.getParagraphContaining(content, matchStart);
        }
    
        if (tab.renderMarkdown) {
            await this.renderCleanMarkdown(matchText, matchEl, match[0], tab.renderOptions);
        } else {
            matchEl.createEl("span", { text: matchText, cls: `regex-match-text ${isRTL ? 'rtl-text' : 'ltr-text'}` });
        }
    
        matchEl.onclick = async () => {
            const matchEnd = matchStart + matchText.length;
            await this.jumpToPosition(matchStart, matchEnd);
        };
    }

    private getParagraphContaining(content: string, position: number): string {
        let start = position;
        while (start > 0 && content[start - 1] !== '\n' && content[start - 1] !== '\r') start--;
        
        let end = position;
        while (end < content.length && content[end] !== '\n' && content[end] !== '\r') end++;
        
        return content.slice(start, end).trim();
    }

    private async renderCleanMarkdown(
        content: string, 
        container: HTMLElement, 
        highlightText: string,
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
        }
    ): Promise<void> {
        const tempContainer = container.createDiv();
        await MarkdownRenderer.renderMarkdown(
            this.fixHtmlStructure(content, renderOptions), 
            tempContainer, 
            "", 
            this.plugin
        );
        this.removeSpecialFormatting(tempContainer, renderOptions);
        this.reapplyHighlighting(tempContainer, highlightText.replace(/<[^>]*>/g, '').trim());
        
        while (tempContainer.firstChild) {
            container.appendChild(tempContainer.firstChild);
        }
        tempContainer.remove();
    }

    private fixHtmlStructure(
        content: string,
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
        }
    ): string {
        let result = content;
        
        if (!renderOptions.headings) {
            result = result.replace(/^#+\s+(.*$)/gm, '$1');
        }
        
        if (!renderOptions.lists) {
            result = result.replace(/^([-*+]|\d+\.)\s+(.*$)/gm, '$2');
        }
        
        if (!renderOptions.tables) {
            result = result.replace(/^\|.*\|$/gm, '');
        }
        
        if (!renderOptions.quotes) {
            result = result.replace(/^>\s+(.*$)/gm, '$1');
        }
        
        if (!renderOptions.code) {
            result = result.replace(/```[\s\S]*?```/g, '');
            result = result.replace(/`[^`]+`/g, match => match.slice(1, -1));
        }
        
        if (!renderOptions.math) {
            result = result.replace(/\$\$[\s\S]*?\$\$/g, '');
            result = result.replace(/\$[^$]+\$/g, match => match.slice(1, -1));
        }
        
        if (!renderOptions.footnotes) {
            result = result.replace(/\[\^(\d+)\]/g, '');
            result = result.replace(/^\[\^(\d+)\]:.*$/gm, '');
        }
        
        if (!renderOptions.marks) {
            result = result.replace(/==([^=]+)==/g, '$1');
            result = result.replace(/<mark[^>]*>/g, '<span>')
                          .replace(/<\/mark>/g, '</span>');
        }
        
        if (!renderOptions.underlines) {
            result = result.replace(/__([^_]+)__/g, '$1');
            result = result.replace(/<u>/g, '')
                          .replace(/<\/u>/g, '');
        }
        
        return result;
    }

    private removeSpecialFormatting(
        container: HTMLElement,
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
        }
    ): void {
        if (!renderOptions.headings) {
            container.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.lists) {
            container.querySelectorAll('ul, ol, li').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.tables) {
            container.querySelectorAll('table, tr, td, th').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.quotes) {
            container.querySelectorAll('blockquote').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.code) {
            container.querySelectorAll('pre, code').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.math) {
            container.querySelectorAll('.math').forEach(el => {
                el.remove();
            });
        }
        
        if (!renderOptions.footnotes) {
            container.querySelectorAll('.footnote-ref, .footnote').forEach(el => {
                el.remove();
            });
        }
        
        if (!renderOptions.marks) {
            container.querySelectorAll('mark').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
        
        if (!renderOptions.underlines) {
            container.querySelectorAll('u').forEach(el => {
                const span = document.createElement('span');
                span.textContent = el.textContent;
                el.replaceWith(span);
            });
        }
    }

    private reapplyHighlighting(container: HTMLElement, highlightText: string): void {
        if (!highlightText) return;

        container.querySelectorAll('.temp-mark').forEach(el => {
            const mark = document.createElement('mark');
            mark.innerHTML = el.innerHTML;
            el.replaceWith(mark);
        });

        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        const nodes: Text[] = [];
        let node: Text | null;
        
        while (node = walker.nextNode() as Text | null) {
            if (node.textContent?.includes(highlightText)) nodes.push(node);
        }

        for (const node of nodes) {
            const index = node.textContent!.indexOf(highlightText);
            if (index >= 0) {
                const matchNode = node.splitText(index);
                matchNode.splitText(highlightText.length);
                
                const span = document.createElement("span");
                span.className = "regex-highlight";
                span.textContent = highlightText;
                matchNode.parentNode?.replaceChild(span, matchNode);
            }
        }
    }

    private isRTL(text: string): boolean {
        const rtlRanges = [[0x0590, 0x08FF], [0xFB1D, 0xFDFD], [0xFE70, 0xFEFF]];
        for (let i = 0; i < text.length; i++) {
            const code = text.charCodeAt(i);
            if (rtlRanges.some(([start, end]) => code >= start && code <= end)) return true;
        }
        return false;
    }

    private getLineNumber(content: string, position: number): number {
        let charCount = 0;
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
            charCount += lines[i].length + 1;
            if (charCount > position) return i;
        }
        return 0;
    }
    
    private async jumpToPosition(startPos: number, endPos: number): Promise<void> {
        const file = this.currentFile;
        if (!file) {
            new Notice("No file is open.");
            return;
        }
    
        const leaf = this.app.workspace.getLeavesOfType("markdown").find(l => 
            (l.view as MarkdownView)?.file?.path === file.path
        );
        if (!leaf) {
            new Notice("No open editor found for this note.");
            return;
        }
    
        const view = leaf.view as MarkdownView;
        const editor = view.editor;
        if (!editor) return;
    
        const content = editor.getValue();
        const lines = content.split("\n");
        let charCount = 0;
        let lineNumber = 0;
        let startCh = 0;
        let endCh = 0;
    
        for (let i = 0; i < lines.length; i++) {
            const lineLength = lines[i].length + 1;
            if (charCount + lineLength > startPos && startCh === 0) {
                lineNumber = i;
                startCh = startPos - charCount;
            }
            if (charCount + lineLength > endPos && endCh === 0) {
                endCh = endPos - charCount;
                break;
            }
            charCount += lineLength;
        }
    
        editor.setSelection({ line: lineNumber, ch: startCh }, { line: lineNumber, ch: endCh });
        editor.scrollIntoView({ from: { line: lineNumber, ch: startCh }, to: { line: lineNumber, ch: endCh } }, true);
    }
    
    private safeRegex(pattern: string): RegExp | null {
        if (!pattern.trim()) return null;
        try {
            return new RegExp(pattern, "gmu");
        } catch {
            return null;
        }
    }
}