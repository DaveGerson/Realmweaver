import React from 'react';
import ReactDOM from 'react-dom/client';
// Type is self-hosted (index.css, Theme tokens), so no font request leaves this origin.
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/literata';
import '@fontsource-variable/literata/wght-italic.css';
import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import App from './App';
import { ToastProvider } from '@/hooks/useToast';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { installDeviceUiScale } from '@/utils/deviceScale';
import { beginSession } from '@/utils/titleFirst';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// Decided before React renders, so nothing flashes.
beginSession();
installDeviceUiScale();

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary scope="root">
      <ToastProvider>
        <ConfirmDialogProvider>
          <App />
        </ConfirmDialogProvider>
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
