import { useConfirmDialog } from '@/hooks/useConfirmDialog';

export function useDeleteCampaignConfirm(): (title: string) => Promise<boolean> {
  const { confirm } = useConfirmDialog();
  return (title) =>
    confirm(
      `Delete “${title}”?`,
      'This will permanently delete the campaign and all its content. This action cannot be undone.',
      { variant: 'danger', confirmLabel: 'Delete Campaign', cancelLabel: 'Cancel' },
    );
}
