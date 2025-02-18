export interface ProofRequestConfig {
  applicationId: string;
  providerId: string;
  sessionId: string;
  context: {
    contextAddress: string;
    contextMessage: string;
  };
  requestedProof: {
    url: string;
    parameters: Record<string, string>;
  };
  appCallbackUrl: string;
  signature: string;
  timeStamp: string;
}
export interface GenerateConfigResponse {
  reclaimProofRequestConfig: string;
}
