import React from 'react';
import { Button } from './Button';
import { Icons } from './Icons';
import { campaignService } from '../../services/campaignService';

// ── Types ─────────────────────────────────────────────────────────────────

interface ErrorBoundaryProps {
    children: React.ReactNode;
    /** Optional custom fallback UI. Receives the error and a reset callback. */
    fallback?: (error: Error, reset: () => void) => React.ReactNode;
    /**
     * Finding #19 (verifier follow-up): this same component is now used both
     * as the ViewRouter-subtree boundary ('view', the default — a throw there
     * really is isolated to the current view) and as the app-root boundary in
     * index.tsx ('root' — a throw there means the WHOLE app is down, so the
     * "isolated to the current view" claim would be false). Defaults to
     * 'view' so every pre-existing call site keeps its current, accurate copy.
     */
    scope?: 'root' | 'view';
}

interface ErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
}

// ── ErrorBoundary ─────────────────────────────────────────────────────────

/**
 * React class-based error boundary. Catches runtime errors in the component
 * tree below it and renders a recovery screen instead of a blank page.
 *
 * Usage:
 *   <ErrorBoundary>
 *     <MyComponent />
 *   </ErrorBoundary>
 *
 * With custom fallback:
 *   <ErrorBoundary fallback={(err, reset) => <MyFallback error={err} onReset={reset} />}>
 *     <MyComponent />
 *   </ErrorBoundary>
 */
// Use a type alias to let TypeScript infer the full interface of React.Component
type ReactComponentInstance = React.Component<ErrorBoundaryProps, ErrorBoundaryState>;

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
    // Declare instance members explicitly so TypeScript resolves them even
    // when useDefineForClassFields is false.
    declare state: ErrorBoundaryState;
    declare props: Readonly<ErrorBoundaryProps> & Readonly<{ children?: React.ReactNode }>;
    declare setState: ReactComponentInstance['setState'];

    constructor(props: ErrorBoundaryProps) {
        super(props);
        (this as unknown as { state: ErrorBoundaryState }).state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo): void {
        console.error('[ErrorBoundary] Uncaught error:', error);
        console.error('[ErrorBoundary] Component stack:', info.componentStack);
    }

    reset = (): void => {
        this.setState({ hasError: false, error: null });
    };

    // Finding #61: flush the debounced (AUTO_SAVE_DELAY_MS) pending campaign
    // write before reloading, so up to 2s of unsaved edits made right before
    // the throw are not discarded by the reload.
    handleReload = (): void => {
        try {
            // Synchronous flush — saveCampaign() defers its write via
            // setTimeout(0), which window.location.reload() would cancel.
            campaignService.flushPendingSave();
        } catch (e) {
            console.error('[ErrorBoundary] Failed to flush pending save before reload:', e);
        }
        window.location.reload();
    };

    render(): React.ReactNode {
        const { hasError, error } = this.state;
        const { children, fallback, scope = 'view' } = this.props;

        if (!hasError || !error) {
            return children;
        }

        // Custom fallback takes precedence
        if (fallback) {
            return fallback(error, this.reset);
        }

        // Default recovery screen. The root boundary IS the page (App never
        // rendered), so it paints the app's own backdrop edge to edge; the
        // view boundary sits inside <main> and stays transparent over it.
        const isRoot = scope === 'root';
        const Heading = isRoot ? 'h1' : 'h2';
        return (
            <div
                className={
                    isRoot
                        ? 'app-backdrop flex min-h-screen w-full flex-col items-center justify-center px-4 py-12 text-slate-100'
                        : 'flex min-h-full w-full flex-col items-center justify-center px-4 py-12 text-slate-100 sm:p-8'
                }
            >
                <div className="w-full max-w-md text-center space-y-6">
                    {/* A neutral tile, not an alarm: the GM's data is safe. */}
                    <div className="flex justify-center">
                        <span
                            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-slate-300 shadow-card"
                            aria-hidden="true"
                        >
                            <Icons.AlertTriangle className="h-6 w-6" />
                        </span>
                    </div>

                    {/* Heading */}
                    <div>
                        <Heading className="mb-2 font-display text-3xl font-semibold leading-tight text-slate-50">
                            Something went wrong
                        </Heading>
                        <p className="text-slate-400 text-sm leading-relaxed">
                            {isRoot ? (
                                <>
                                    An unexpected error crashed the whole app, not just one view.
                                    Your saved campaign data is safe on disk, but nothing here is isolated —
                                    reload to recover.
                                </>
                            ) : (
                                <>
                                    An unexpected error occurred in this part of the app.
                                    Your campaign data is safe — this error is isolated to the current view.
                                </>
                            )}
                        </p>
                    </div>

                    {/* Error detail (collapsible) — for a bug report, not an alarm */}
                    <details className="group surface-inset rounded-xl text-left">
                        <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200 [&::-webkit-details-marker]:hidden">
                            <Icons.ChevronRight className="h-3.5 w-3.5 flex-shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
                            Error details
                        </summary>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words px-4 pb-3 font-mono text-xs leading-relaxed text-slate-400">
                            {error.message}
                        </pre>
                    </details>

                    {/* Actions */}
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <Button
                            variant="primary"
                            size="lg"
                            onClick={this.reset}
                        >
                            Try Again
                        </Button>
                        <Button
                            variant="secondary"
                            size="lg"
                            onClick={this.handleReload}
                        >
                            Reload App
                        </Button>
                    </div>
                </div>
            </div>
        );
    }
}
