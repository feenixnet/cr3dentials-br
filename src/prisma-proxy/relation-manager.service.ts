import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Injectable()
export class RelationManagerService {
  private relatedFields = new Map<string, Map<string, string[]>>();

  constructor() {
    this.initializeRelatedFields();
  }

  private initializeRelatedFields() {
    const models = Prisma.dmmf.datamodel.models;

    models.forEach((model) => {
      const relationFields = new Map<string, string[]>();

      model.fields
        .filter((field) => field.relationName)
        .forEach((field) => {
          const relatedModel = models.find(
            (m) => m.name.toLowerCase() === field.type.toLowerCase(),
          );

          if (relatedModel) {
            const currentFields =
              relationFields.get(relatedModel.name.toLowerCase()) || [];
            relationFields.set(relatedModel.name.toLowerCase(), [
              ...currentFields,
              field.name,
            ]);
          }
        });

      if (relationFields.size > 0) {
        this.relatedFields.set(model.name.toLowerCase(), relationFields);
      }
    });
  }

  addRelatedFields(
    entityType: string,
    modelRelations: Record<string, string[]>,
  ) {
    if (!this.relatedFields.has(entityType)) {
      this.relatedFields.set(entityType, new Map());
    }

    const entityMap = this.relatedFields.get(entityType)!;
    Object.entries(modelRelations).forEach(([model, fields]) => {
      entityMap.set(model, fields);
    });
  }

  getRelatedModels(model: string): Map<string, string[]> | undefined {
    return this.relatedFields.get(model.toLowerCase());
  }
}
