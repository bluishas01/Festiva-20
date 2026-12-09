import React from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { FestivaButton } from '../ui/FestivaUI';

interface AdminDeleteModalProps {
  deleteConfirm: { type: string; id: string; label: string } | null;
  deleting: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export const AdminDeleteModal: React.FC<AdminDeleteModalProps> = ({
  deleteConfirm,
  deleting,
  onConfirm,
  onClose,
}) => {
  if (!deleteConfirm) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3 text-red-600">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100">
            <AlertTriangle className="h-6 w-6 text-red-600" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#1F1112]">Confirmar eliminación definitiva</h3>
            <p className="text-xs text-[#6E5A58]">Esta acción no se puede deshacer en la base de datos.</p>
          </div>
        </div>
        <div className="rounded-2xl border border-red-100 bg-red-50/60 p-3.5 text-xs text-red-950">
          <p className="font-semibold">¿Seguro que deseas eliminar permanentemente el siguiente registro?</p>
          <p className="mt-1 font-mono text-[11px] text-red-800 break-words">{deleteConfirm.label}</p>
        </div>
        <div className="flex justify-end gap-2.5 pt-2">
          <FestivaButton
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={deleting}
          >
            Cancelar
          </FestivaButton>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 transition-colors shadow-md"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{deleting ? 'Eliminando...' : 'Sí, eliminar definitivamente'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
