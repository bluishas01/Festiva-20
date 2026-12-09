import React from 'react';
import { Check, Clock, Trash2 } from 'lucide-react';
import {
  formatDateEs,
  type EventTask,
  type TaskPhase,
  type TaskPriority,
} from '../../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  festivaInputClass,
  festivaSelectClass,
} from '../ui/FestivaUI';

interface EventTasksPanelProps {
  tasks: EventTask[];
  taskTitle: string;
  taskPhase: TaskPhase;
  taskPriority: TaskPriority;
  taskDueDate: string;
  taskTimeSlot: string;
  savingTask?: boolean;
  busyTaskId?: string | null;
  onChangeTitle: (v: string) => void;
  onChangePhase: (v: TaskPhase) => void;
  onChangePriority: (v: TaskPriority) => void;
  onChangeDueDate: (v: string) => void;
  onChangeTimeSlot: (v: string) => void;
  onAddTask: (e: React.FormEvent) => void;
  onToggleTask: (task: EventTask) => void;
  onDeleteTask: (taskId: string) => void;
}

export const EventTasksPanel: React.FC<EventTasksPanelProps> = ({
  tasks,
  taskTitle,
  taskPhase,
  taskPriority,
  taskDueDate,
  taskTimeSlot,
  savingTask = false,
  busyTaskId = null,
  onChangeTitle,
  onChangePhase,
  onChangePriority,
  onChangeDueDate,
  onChangeTimeSlot,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}) => {
  const checklistTasks = tasks.filter((t) => t.phase === 'checklist');
  const timelineTasks = tasks
    .filter((t) => t.phase === 'timeline')
    .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={onAddTask} className="lg:col-span-4 festiva-card rounded-3xl p-5 space-y-3 h-fit">
        <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Agregar pendiente o actividad</h3>
        <div>
          <label className="block text-xs font-semibold text-[#1F1112] mb-1">Descripción</label>
          <input
            type="text"
            required
            maxLength={160}
            value={taskTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="Ej. Confirmar prueba de menú / Llegada del DJ"
            className={festivaInputClass}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Tipo</label>
            <select
              value={taskPhase}
              onChange={(e) => onChangePhase(e.target.value as TaskPhase)}
              className={festivaSelectClass}
            >
              <option value="checklist">Lista de pendientes</option>
              <option value="timeline">Cronograma del día</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Prioridad</label>
            <select
              value={taskPriority}
              onChange={(e) => onChangePriority(e.target.value as TaskPriority)}
              className={festivaSelectClass}
            >
              <option value="alta">Alta</option>
              <option value="media">Media</option>
              <option value="baja">Baja</option>
            </select>
          </div>
        </div>
        {taskPhase === 'checklist' ? (
          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Fecha límite</label>
            <input
              type="date"
              value={taskDueDate}
              onChange={(e) => onChangeDueDate(e.target.value)}
              className={festivaInputClass}
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-semibold text-[#1F1112] mb-1">Horario (ej. 19:30)</label>
            <input
              type="time"
              value={taskTimeSlot}
              onChange={(e) => onChangeTimeSlot(e.target.value)}
              className={festivaInputClass}
            />
          </div>
        )}
        <FestivaButton type="submit" variant="primary" disabled={savingTask} className="w-full">
          {savingTask ? 'Agregando...' : 'Agregar al plan'}
        </FestivaButton>
      </form>

      <div className="lg:col-span-8 space-y-6">
        <FestivaCard>
          <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Lista de pendientes</h3>
          {checklistTasks.length === 0 ? (
            <p className="mt-3 text-xs text-[#6E5A58]">
              Todavía no tienes pendientes. Agrega tus tareas o pídele ideas a tu asistente FESTIVA.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E5D7D3]">
              {checklistTasks.map((t) => (
                <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={busyTaskId === t.id}
                    onClick={() => onToggleTask(t)}
                    className="flex items-center gap-3 text-left flex-1 min-w-0 disabled:opacity-50"
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded border shrink-0 ${
                        t.completed ? 'border-[#C81E2B] bg-[#C81E2B] text-white' : 'border-[#6E5A58]'
                      }`}
                    >
                      {t.completed && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm truncate ${t.completed ? 'line-through text-[#6E5A58]' : 'text-[#1F1112]'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-[#6E5A58]">
                        Prioridad {t.priority} {t.dueDate ? `· ${formatDateEs(t.dueDate)}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyTaskId === t.id}
                    onClick={() => onDeleteTask(t.id)}
                    className="p-2 text-[#6E5A58] hover:text-red-700 disabled:opacity-50"
                    aria-label="Eliminar tarea"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </FestivaCard>

        <FestivaCard>
          <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Cronograma del día del evento</h3>
          {timelineTasks.length === 0 ? (
            <p className="mt-3 text-xs text-[#6E5A58]">
              Agrega horarios clave (recepción, banquete, vals, pastel) para coordinar tu evento.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E5D7D3]">
              {timelineTasks.map((t) => (
                <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#C81E2B] tabular-nums shrink-0 flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {t.timeSlot || '--:--'}
                    </span>
                    <span className="text-sm text-[#1F1112] truncate">{t.title}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busyTaskId === t.id}
                    onClick={() => onDeleteTask(t.id)}
                    className="p-2 text-[#6E5A58] hover:text-red-700 disabled:opacity-50"
                    aria-label="Eliminar actividad"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </FestivaCard>
      </div>
    </div>
  );
};
