const API_BASE_URL = "/api";

async function handleResponse(response) {
  const data = await response.json();

  if (!response.ok || data.success === false) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

async function get(endpoint) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`);

  return handleResponse(response);
}

async function uploadTransactions(file, sheetName = "", website = "lumzair") {
  const formData = new FormData();

  formData.append("file", file);
  formData.append("website", website);

  if (sheetName) {
    formData.append("sheetName", sheetName);
  }

  const response = await fetch(`${API_BASE_URL}/transactions/preview`, {
    method: "POST",
    body: formData,
  });

  return handleResponse(response);
}

export const api = {
  getHealth: () => get("/health"),
  getWebsites: () => get("/websites"),
  uploadTransactions,
};

// Start a new background generation job.
export async function startBatchJob(type, file, sheetName, website) {
  const formData = new FormData();

  formData.append("file", file);
  formData.append("website", website);

  if (sheetName) {
    formData.append("sheetName", sheetName);
  }

  const response = await fetch(`${API_BASE_URL}/batch/jobs/${type}`, {
    method: "POST",
    body: formData,
  });

  return handleResponse(response);
}

// Read current generation progress.
export async function getBatchJob(jobId) {
  return get(`/batch/jobs/${encodeURIComponent(jobId)}`);
}

// Download the ZIP after generation completes.
export async function downloadBatchJob(jobId) {
  const response = await fetch(
    `${API_BASE_URL}/batch/jobs/${encodeURIComponent(jobId)}/download`,
  );

  if (!response.ok) {
    const data = await response.json().catch(() => null);

    throw new Error(data?.message || "Unable to download generated ZIP.");
  }

  return {
    blob: await response.blob(),

    filename:
      response.headers
        .get("Content-Disposition")
        ?.match(/filename="([^"]+)"/)?.[1] || "documents.zip",
  };
}
