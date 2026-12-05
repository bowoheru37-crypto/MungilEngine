declare module 'gltf-validator' {
  export interface GltfValidationMessage {
    code: string;
    message: string;
    severity: number;
    pointer?: string;
  }

  export interface GltfValidationReport {
    issues: {
      numErrors: number;
      numWarnings: number;
      numInfos: number;
      numHints: number;
      messages: GltfValidationMessage[];
    };
  }

  export function validateBytes(
    data: Uint8Array,
    options?: {
      uri?: string;
      format?: 'glb' | 'gltf';
      writeTimestamp?: boolean;
      maxIssues?: number;
    }
  ): Promise<GltfValidationReport>;
}
