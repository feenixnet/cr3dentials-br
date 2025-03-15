import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class RelationManagerService {
  private readonly modelRelations = new Map<string, Map<string, string[]>>();
  private readonly logger = new Logger(RelationManagerService.name);

  registerRelation(
    sourceModel: string,
    targetModel: string,
    relationField: string,
  ): void {
    if (!this.modelRelations.has(sourceModel)) {
      this.modelRelations.set(sourceModel, new Map<string, string[]>());
    }

    const modelRelations = this.modelRelations.get(sourceModel);
    if (!modelRelations?.has(targetModel)) {
      modelRelations?.set(targetModel, []);
    }

    const fields = modelRelations?.get(targetModel);
    if (!fields?.includes(relationField)) {
      fields?.push(relationField);
    }
  }

  /**
   * Gets models related to the specified model
   */
  getRelatedModels(model: string): Map<string, string[]> | undefined {
    return this.modelRelations.get(model);
  }

  /**
   * Gets all models that have a relation to the specified model
   */
  getDependentModels(model: string): Array<[string, string[]]> {
    const dependents: Array<[string, string[]]> = [];

    this.modelRelations.forEach((relations, sourceModel) => {
      relations.forEach((fields, targetModel) => {
        if (targetModel === model) {
          dependents.push([sourceModel, fields]);
        }
      });
    });

    return dependents;
  }
}
