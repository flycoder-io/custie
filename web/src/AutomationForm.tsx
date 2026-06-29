import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type AutomationType } from './api';
import { PromptEditor } from './PromptEditor';
import { StringListField } from './StringListField';

const TYPES: AutomationType[] = ['schedule', 'trigger', 'mention-trigger'];
const MODELS = ['', 'sonnet', 'opus', 'haiku'];

type FormValues = Record<string, unknown>;

function defaultsFor(type: AutomationType): FormValues {
  if (type === 'schedule')
    return {
      name: '',
      enabled: true,
      cron: '',
      channel: '',
      timezone: 'Australia/Sydney',
      model: '',
      cwd: '',
      catchup: false,
      silent: false,
      prompt: '',
    };
  if (type === 'trigger')
    return {
      name: '',
      enabled: true,
      patterns: [],
      channels: [],
      require_mention: false,
      cooldown: 300,
      model: '',
      prompt: '',
    };
  return {
    name: '',
    enabled: true,
    user: '',
    target_channel: '',
    react_with: '',
    include_thread_replies: true,
    dedup_per_thread: true,
    source_channels: [],
    model: '',
    prompt: '',
  };
}

/** Drop empty-string / undefined optional fields so the YAML stays clean. */
function compact(values: FormValues): FormValues {
  const out: FormValues = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === '' || v === undefined || v === null) continue;
    if (typeof v === 'number' && Number.isNaN(v)) continue;
    out[k] = v;
  }
  return out;
}

export function AutomationForm() {
  const params = useParams<{ type: string; name?: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const name = params.name;
  const editing = Boolean(name);
  const t = (params.type ?? 'schedule') as AutomationType;
  const validType = TYPES.includes(t);

  const channels = useQuery({ queryKey: ['channels'], queryFn: api.channels });
  const existing = useQuery({
    queryKey: ['automation', t, name],
    queryFn: () => api.getAutomation(t, name as string),
    enabled: editing && validType,
  });

  const { register, handleSubmit, control, reset, formState } = useForm<FormValues>({
    defaultValues: defaultsFor(validType ? t : 'schedule'),
  });

  useEffect(() => {
    if (editing && existing.data) reset(existing.data as unknown as FormValues);
  }, [editing, existing.data, reset]);

  const save = useMutation({
    mutationFn: (values: FormValues) =>
      editing
        ? api.updateAutomation(t, name as string, compact(values))
        : api.createAutomation(t, compact(values)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      navigate('/automations');
    },
  });

  const del = useMutation({
    mutationFn: () => api.deleteAutomation(t, name as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      navigate('/automations');
    },
  });

  if (!validType) return <p className="error">Unknown type: {params.type}</p>;

  const channelOptions = channels.data?.channels ?? [];
  const ChannelSelect = ({ field }: { field: string }) => (
    <select {...register(field, { required: true })}>
      <option value="">— select channel —</option>
      {channelOptions.map((c) => (
        <option key={c.id} value={`#${c.name}`}>
          #{c.name}
        </option>
      ))}
    </select>
  );

  return (
    <form className="auto-form" onSubmit={handleSubmit((v) => save.mutate(v))}>
      <h3>{editing ? `Edit ${name}` : `New ${t}`}</h3>
      {save.error && <p className="error">{(save.error as Error).message}</p>}

      <label>
        Name
        <input {...register('name', { required: true })} />
      </label>
      <label className="row">
        <input type="checkbox" {...register('enabled')} /> Enabled
      </label>

      {t === 'schedule' && (
        <>
          <label>
            Cron
            <input {...register('cron', { required: true })} />
          </label>
          <label>
            Channel
            <ChannelSelect field="channel" />
          </label>
          <label>
            Timezone
            <input {...register('timezone')} />
          </label>
          <label>
            cwd
            <input {...register('cwd')} />
          </label>
          <label className="row">
            <input type="checkbox" {...register('catchup')} /> Catchup
          </label>
          <label className="row">
            <input type="checkbox" {...register('silent')} /> Silent
          </label>
        </>
      )}

      {t === 'trigger' && (
        <>
          <label>
            Patterns
            <Controller
              name="patterns"
              control={control}
              render={({ field }) => (
                <StringListField
                  value={field.value as string[]}
                  onChange={field.onChange}
                  placeholder="comma-separated; * = all"
                />
              )}
            />
          </label>
          <label>
            Channels
            <Controller
              name="channels"
              control={control}
              render={({ field }) => (
                <StringListField
                  value={field.value as string[]}
                  onChange={field.onChange}
                  placeholder="comma-separated; * = all"
                />
              )}
            />
          </label>
          <label className="row">
            <input type="checkbox" {...register('require_mention')} /> Require mention
          </label>
          <label>
            Cooldown (s)
            <input type="number" {...register('cooldown', { valueAsNumber: true, min: 0 })} />
          </label>
        </>
      )}

      {t === 'mention-trigger' && (
        <>
          <label>
            User
            <input {...register('user', { required: true })} placeholder="owner or U…" />
          </label>
          <label>
            Target channel
            <ChannelSelect field="target_channel" />
          </label>
          <label>
            React with
            <input {...register('react_with')} placeholder="emoji, no colon" />
          </label>
          <label className="row">
            <input type="checkbox" {...register('include_thread_replies')} /> Include thread replies
          </label>
          <label className="row">
            <input type="checkbox" {...register('dedup_per_thread')} /> Dedup per thread
          </label>
          <label>
            Source channels
            <Controller
              name="source_channels"
              control={control}
              render={({ field }) => (
                <StringListField
                  value={(field.value as string[]) ?? []}
                  onChange={field.onChange}
                  placeholder="empty = everywhere"
                />
              )}
            />
          </label>
        </>
      )}

      <label>
        Model
        <select {...register('model')}>
          {MODELS.map((m) => (
            <option key={m || 'default'} value={m}>
              {m || 'default'}
            </option>
          ))}
        </select>
      </label>

      <label>
        Prompt
        <Controller
          name="prompt"
          control={control}
          rules={{ required: true }}
          render={({ field }) => (
            <PromptEditor value={(field.value as string) ?? ''} onChange={field.onChange} />
          )}
        />
      </label>

      <div className="row">
        <button type="submit" disabled={save.isPending || !formState.isDirty}>
          {editing ? 'Save' : 'Create'}
        </button>
        <button type="button" onClick={() => navigate('/automations')}>
          Cancel
        </button>
        {editing && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (confirm(`Delete "${name}"?`)) del.mutate();
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
