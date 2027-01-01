/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { LoadError, PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  type FileAction,
  type FileItem,
  FileManager,
} from '@flamingo-stack/openframe-frontend-core/components/ui/file-manager';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { NO_ITEMS } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { useMeshFileManager } from '../../../hooks/use-mesh-file-manager';
import { DeleteConfirmationModal } from './delete-confirmation-modal';
import { FileTransferStatus } from './file-transfer-status';
import { NewFolderModal } from './new-folder-modal';
import { RenameItemModal } from './rename-item-modal';

/**
 * The shortest the page gets: its header, the folder bar, search and the list's header with about three rows. A
 * shorter content area (a short window, the banners above the app, the composer under the page) scrolls the page
 * instead of squeezing the list to nothing.
 */
const PAGE_MIN_HEIGHT = 'min-h-[38rem]';

interface FileManagerContainerProps {
  deviceId: string;
  meshcentralAgentId: string;
  deviceName?: string;
  organizationName?: string;
  className?: string;
}

/**
 * The file manager before the device's file system answers: the real toolbar and table in their `loading` state,
 * with nothing in them, also while the device itself is read (the page's loading scope).
 */
export function FileManagerContainer({
  deviceId,
  meshcentralAgentId,
  deviceName,
  className,
}: FileManagerContainerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const {
    files,
    currentPath,
    selectedFiles,
    connectionState,
    loading,
    isSearching,
    isSearchActive,
    uploadProgress,
    downloadProgress,
    clipboard,
    navigateToPath,
    navigateInto,
    createFolder,
    deleteItems,
    renameItem,
    uploadFile,
    canStartUpload,
    downloadFile,
    cancelDownload,
    cancelUpload,
    cancelSearch,
    searchFiles,
    copyToClipboard,
    cutFiles,
    pasteFiles,
    clearClipboard,
    selectFile,
    selectAll,
    handleFileAction: handleAction,
    retryConnection,
  } = useMeshFileManager({
    meshcentralAgentId,
    isRemote: true,
  });

  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isNewFolderSubmitting, setIsNewFolderSubmitting] = useState(false);

  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [renameContext, setRenameContext] = useState<{ oldName: string } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isRenameSubmitting, setIsRenameSubmitting] = useState(false);

  const [deleteContext, setDeleteContext] = useState<{ fileIds: string[] } | null>(null);

  // Before the device's file system answers there is nothing to list: the manager draws its own loading state with
  // no folder, no selection and search off, and the same instance shows the files once they arrive.
  const held = connectionState === 'disconnected' || (connectionState === 'connecting' && files.length === 0);
  const handleBackToDevice = useSafeBack(routes.devices.details(deviceId));
  const deviceLoading = useLoadingScope();

  const handleNavigate = useCallback(
    (path: string) => {
      navigateToPath(path);
      setSearchQuery('');
    },
    [navigateToPath],
  );

  const handleBreadcrumbClick = useCallback(
    (path: string) => {
      navigateToPath(path);
      setSearchQuery('');
    },
    [navigateToPath],
  );

  const handleSearch = useCallback(
    (query: string) => {
      setSearchQuery(query);
      if (query) {
        searchFiles(query);
      } else {
        if (isSearchActive()) {
          void cancelSearch();
        }
        navigateToPath(currentPath);
      }
    },
    [searchFiles, navigateToPath, currentPath, cancelSearch, isSearchActive],
  );

  const handleSelectFile = useCallback(
    (fileId: string, selected: boolean) => {
      selectFile(fileId, selected);
    },
    [selectFile],
  );

  const handleSelectAll = useCallback(
    (selected: boolean) => {
      selectAll(selected);
    },
    [selectAll],
  );

  const handleFolderOpen = useCallback(
    (file: FileItem) => {
      if (file.type === 'folder') {
        navigateInto(file.name);
        setSearchQuery('');
      }
    },
    [navigateInto],
  );

  const handleFileClick = useCallback(
    (file: FileItem) => {
      if (file.path) {
        const pathParts = file.path.split(/[/\\]/);
        pathParts.pop();
        const directoryPath = pathParts.join(file.path.includes('\\') ? '\\' : '/');

        navigateToPath(directoryPath || '/');
        setSearchQuery('');
      }
    },
    [navigateToPath],
  );

  const handleFileAction = useCallback(
    async (action: FileAction, fileId?: string) => {
      if (action === 'upload') {
        // One upload at a time: while one is going, a toast instead of the picker.
        if (canStartUpload()) fileInputRef.current?.click();
      } else if (action === 'download' && fileId) {
        const fileName = fileId.split('/').pop() || fileId;
        downloadFile(fileName);
      } else if (action === 'rename' && fileId) {
        const fileName = fileId.split('/').pop() || '';
        setRenameContext({ oldName: fileName });
        setRenameValue(fileName);
        setIsRenameModalOpen(true);
      } else if (action === 'delete') {
        const targetFiles = fileId ? [fileId] : selectedFiles;
        if (targetFiles.length > 0) {
          setDeleteContext({ fileIds: targetFiles });
        }
      } else if (action === 'new-folder') {
        setNewFolderName('');
        setIsNewFolderModalOpen(true);
      } else {
        await handleAction(action, fileId);
      }
    },
    [handleAction, selectedFiles, downloadFile, canStartUpload],
  );

  const handleFileUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        await uploadFile(file);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [uploadFile],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'c' && selectedFiles.length > 0) {
        event.preventDefault();
        copyToClipboard();
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'x' && selectedFiles.length > 0) {
        event.preventDefault();
        cutFiles();
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'v' && clipboard) {
        event.preventDefault();
        pasteFiles();
      }

      if (event.key === 'Delete' && selectedFiles.length > 0) {
        event.preventDefault();
        handleFileAction('delete');
      }

      if (event.key === 'Escape') {
        if (selectedFiles.length > 0) {
          selectAll(false);
        } else if (clipboard) {
          clearClipboard();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedFiles, clipboard, copyToClipboard, cutFiles, pasteFiles, clearClipboard, handleFileAction, selectAll]);

  const closeNewFolderModal = useCallback(() => {
    if (isNewFolderSubmitting) return;
    setIsNewFolderModalOpen(false);
    setNewFolderName('');
  }, [isNewFolderSubmitting]);

  const closeRenameModal = useCallback(() => {
    if (isRenameSubmitting) return;
    setIsRenameModalOpen(false);
    setRenameContext(null);
    setRenameValue('');
  }, [isRenameSubmitting]);

  const handleCreateFolder = useCallback(async () => {
    const folderName = newFolderName.trim();
    if (!folderName) return;
    setIsNewFolderSubmitting(true);
    try {
      await createFolder(folderName);
      closeNewFolderModal();
    } finally {
      setIsNewFolderSubmitting(false);
    }
  }, [newFolderName, createFolder, closeNewFolderModal]);

  const handleRename = useCallback(async () => {
    if (!renameContext) return;
    const nextName = renameValue.trim();
    if (!nextName) return;
    if (nextName === renameContext.oldName) {
      closeRenameModal();
      return;
    }
    setIsRenameSubmitting(true);
    try {
      await renameItem(renameContext.oldName, nextName);
      closeRenameModal();
    } finally {
      setIsRenameSubmitting(false);
    }
  }, [renameContext, renameValue, renameItem, closeRenameModal]);

  const closeDeleteModal = useCallback(() => {
    setDeleteContext(null);
  }, []);

  const handleDeleteConfirmed = useCallback(async () => {
    if (!deleteContext) return;
    await deleteItems(deleteContext.fileIds);
    closeDeleteModal();
  }, [deleteContext, deleteItems, closeDeleteModal]);

  return (
    <>
      <PageLayout
        title={'File Manager'}
        // In the page's loading scope the device's name is not here yet: an empty subtitle draws its bar.
        subtitle={deviceLoading ? '' : deviceName || `Device ${deviceId}`}
        className={cn(className, 'h-full', PAGE_MIN_HEIGHT)}
        contentClassName="flex min-h-0 flex-col overflow-hidden"
        backButton={{
          label: 'Back',
          onClick: handleBackToDevice,
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {connectionState === 'failed' ? (
            <LoadError message="Couldn't connect to the device's file system." onRetry={retryConnection} />
          ) : (
            <FileManager
              files={held ? NO_ITEMS : files}
              currentPath={held ? '' : currentPath}
              selectedFiles={held ? NO_ITEMS : selectedFiles}
              deviceName={deviceName || `Device ${deviceId}`}
              searchQuery={searchQuery}
              loading={
                held ||
                loading ||
                connectionState === 'connecting' ||
                connectionState === 'connected_to_server' ||
                (isSearching && files.length === 0) ||
                (searchQuery && files.length === 0 && isSearchActive()) ||
                (connectionState === 'connected_end_to_end' && currentPath === '' && files.length === 0 && !searchQuery)
              }
              isSearching={isSearching}
              showCheckboxes={true}
              showSearch={true}
              showActions={true}
              canPaste={clipboard !== null}
              disableSearch={held || currentPath === '/' || currentPath === ''}
              resultsCount={files.length}
              onNavigate={handleNavigate}
              onBreadcrumbClick={handleBreadcrumbClick}
              onSearch={handleSearch}
              onSelectFile={handleSelectFile}
              onSelectAll={handleSelectAll}
              onFileAction={handleFileAction}
              onFileClick={handleFileClick}
              onFolderOpen={handleFolderOpen}
              className="min-h-0 flex-1"
            />
          )}

          {/* Hidden file input for uploads */}
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileUpload} multiple={false} />
        </div>

        <NewFolderModal
          isOpen={isNewFolderModalOpen}
          folderName={newFolderName}
          submitting={isNewFolderSubmitting}
          onChange={setNewFolderName}
          onSubmit={handleCreateFolder}
          onClose={closeNewFolderModal}
        />

        <RenameItemModal
          isOpen={isRenameModalOpen}
          value={renameValue}
          submitting={isRenameSubmitting}
          onChange={setRenameValue}
          onSubmit={handleRename}
          onClose={closeRenameModal}
        />

        <DeleteConfirmationModal
          isOpen={!!deleteContext}
          itemCount={deleteContext?.fileIds.length || 0}
          onClose={closeDeleteModal}
          onConfirm={handleDeleteConfirmed}
        />
      </PageLayout>
      {/* After the page, outside its clipped content box, so it can stick to the bottom of what is in view. */}
      <FileTransferStatus
        uploadProgress={uploadProgress}
        downloadProgress={downloadProgress}
        clipboard={clipboard}
        onCancelUpload={cancelUpload}
        onCancelDownload={cancelDownload}
        onClearClipboard={clearClipboard}
      />
    </>
  );
}
