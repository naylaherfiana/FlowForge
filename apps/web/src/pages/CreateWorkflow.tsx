import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, WorkflowDefinition } from '../api';
import DagViewer from '../components/DagViewer';
import { ArrowLeft, Edit3, Wand2 } from 'lucide-react';

export default function CreateWorkflowPage() {
  const [mode, setMode] = useState<'manual' | 'ai'>('manual');
  
  // AI mode state
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedDag, setGeneratedDag] = useState<WorkflowDefinition | null>(null);
  const [workflowName, setWorkflowName] = useState('');
  const [workflowDescription, setWorkflowDescription] = useState('');
  
  // Manual mode state
  const [jsonInput, setJsonInput] = useState('{\n  "name": "My Workflow",\n  "description": "Example workflow",\n  "steps": []\n}');
  const [jsonError, setJsonError] = useState('');
  
  const [isSaving, setIsSaving] = useState(false);
  const navigate = useNavigate();

  const handleGenerate = async () => {
    if (!prompt) return;
    setIsGenerating(true);
    try {
      const result = await api.generateDag(prompt);
      setGeneratedDag(result);
      setWorkflowName(result.name);
      setWorkflowDescription(result.description || '');
    } catch (err: any) {
      alert(err.message || 'Failed to generate DAG');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async (definition: WorkflowDefinition) => {
    setIsSaving(true);
    try {
      const res = await api.createWorkflow({
        name: definition.name,
        description: definition.description,
        steps: definition.steps,
        globalTimeoutMs: definition.globalTimeoutMs
      });
      navigate(`/workflows/${res.id}`);
    } catch (err: any) {
      alert(err.message || 'Failed to save workflow');
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualSave = () => {
    try {
      setJsonError('');
      const parsed = JSON.parse(jsonInput);
      if (!parsed.name || !Array.isArray(parsed.steps)) {
        throw new Error('Invalid schema: must contain "name" and "steps" array');
      }
      handleSave(parsed);
    } catch (err: any) {
      setJsonError(err.message);
    }
  };

  return (
    <div className="animate-in">
      <Link to="/workflows" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} /> Back to Workflows
      </Link>

      <div className="page-header">
        <h1 className="page-title">Create Workflow</h1>
        <p className="page-subtitle">Design your automated process</p>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
          <button 
            className={`btn ${mode === 'manual' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMode('manual')}
          >
            <Edit3 size={16} /> Manual JSON
          </button>
          <button 
            className={`btn ${mode === 'ai' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMode('ai')}
          >
            <Wand2 size={16} /> AI Generation
          </button>
        </div>

        {mode === 'manual' && (
          <div>
            <div className="form-group">
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Workflow JSON Definition</label>
              <textarea 
                className="input" 
                style={{ height: 300, fontFamily: 'monospace', fontSize: 13 }}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
              />
              {jsonError && <div style={{ color: 'var(--error)', marginTop: 8, fontSize: 13 }}>{jsonError}</div>}
            </div>
            <button 
              className="btn btn-primary" 
              onClick={handleManualSave}
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : 'Save Workflow'}
            </button>
          </div>
        )}

        {mode === 'ai' && (
          <div>
            <div className="form-group">
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Describe your workflow in plain English</label>
              <textarea 
                className="input" 
                style={{ height: 100 }}
                placeholder="e.g. Fetch user data from an API, delay for 5 seconds, then send an email."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>
            <button 
              className="btn btn-primary" 
              onClick={handleGenerate}
              disabled={isGenerating || !prompt.trim()}
            >
              {isGenerating ? 'Generating...' : 'Generate DAG'}
            </button>

            {generatedDag && (
              <div style={{ marginTop: 32 }}>
                <h3 style={{ marginBottom: 16 }}>Preview & Save Workflow</h3>
                
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Workflow Name</label>
                  <input 
                    type="text" 
                    className="input" 
                    value={workflowName}
                    onChange={(e) => setWorkflowName(e.target.value)}
                    required
                    placeholder="Enter workflow name"
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label className="form-label">Description</label>
                  <input 
                    type="text" 
                    className="input" 
                    value={workflowDescription}
                    onChange={(e) => setWorkflowDescription(e.target.value)}
                    placeholder="Enter workflow description"
                  />
                </div>

                <div style={{ height: 400, border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', marginBottom: 16 }}>
                  <DagViewer definition={{ ...generatedDag, name: workflowName, description: workflowDescription }} />
                </div>
                <button 
                  className="btn btn-success" 
                  onClick={() => handleSave({ ...generatedDag, name: workflowName, description: workflowDescription })}
                  disabled={isSaving || !workflowName.trim()}
                >
                  {isSaving ? 'Saving...' : 'Save Workflow'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
