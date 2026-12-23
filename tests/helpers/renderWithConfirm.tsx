import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';

/** `render` inside the confirm dialog's provider, for a component that asks before it discards work. */
export const renderWithConfirm = (ui: ReactElement) => render(ui, { wrapper: ConfirmDialogProvider });
