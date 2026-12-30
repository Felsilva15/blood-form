// A hand-authored product graph around a single ordinary kernel STEP solid.
// All numbers belong to the relationship fixture, independently of the B-rep.
export const referenceProduct = (base: number, rep: number) => `
#${base}=PRODUCT('fixture','fixture','',(#3));
#${base + 1}=PRODUCT_DEFINITION_FORMATION('','',#${base});
#${base + 2}=PRODUCT_DEFINITION('design','',#${base + 1},#6);
#${base + 3}=PRODUCT_DEFINITION_SHAPE('','',#${base + 2});
#${base + 4}=SHAPE_DEFINITION_REPRESENTATION(#${base + 3},#${rep});`

export const referenceUsage = (
  base: number,
  parent: number,
  child: number,
  from: number,
  to: number,
  axis: number,
) => `
#${base}=NEXT_ASSEMBLY_USAGE_OCCURRENCE('${base}','fixture','',#${parent},#${child},$);
#${base + 1}=PRODUCT_DEFINITION_SHAPE('','',#${base});
#${base + 2}=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#${base + 3},#${base + 1});
#${base + 3}=(REPRESENTATION_RELATIONSHIP('','',#${from},#${to})
 REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${base + 4}) SHAPE_REPRESENTATION_RELATIONSHIP());
#${base + 4}=ITEM_DEFINED_TRANSFORMATION('','',#7805,#${axis});`

export function referenceStep(step: string, count = 2) {
  const records = `
#7801=DIRECTION('',(1.,0.,0.));
#7802=DIRECTION('',(0.,1.,0.));
#7803=DIRECTION('',(0.,0.,1.));
#7804=CARTESIAN_POINT('',(0.,0.,0.));
#7805=AXIS2_PLACEMENT_3D('',#7804,#7803,#7801);
#7806=CARTESIAN_POINT('',(20.,5.,0.));
#7807=AXIS2_PLACEMENT_3D('',#7806,#7803,#7802);
#7808=CARTESIAN_POINT('',(0.,35.,0.));
#7809=DIRECTION('',(0.,-1.,0.));
#7810=AXIS2_PLACEMENT_3D('',#7808,#7809,#7801);
${referenceProduct(8000, 8005)}
#8005=SHAPE_REPRESENTATION('assembly',(#7805,#7807,#7810),#13);
${Array.from({ length: count }, (_, i) => referenceUsage(8100 + i * 5, 8002, 7, 16, 8005, i % 2 === 0 ? 7807 : 7810)).join('')}
`
  return step
    .replace(
      "#16=ADVANCED_BREP_SHAPE_REPRESENTATION('',(",
      "#16=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#7805,",
    )
    .replace('DATA;', 'DATA;' + records)
}

export function stackedStep(step: string) {
  return step.replace(
    'DATA;',
    'DATA;' +
      referenceProduct(9000, 9005) +
      `
#9005=SHAPE_REPRESENTATION('stack',(#7805,#9006,#9007),#13);
#9006=AXIS2_PLACEMENT_3D('',#9008,#7801,#9010);
#9007=AXIS2_PLACEMENT_3D('',#9009,#7803,#7801);
#9008=CARTESIAN_POINT('',(0.,0.,5.));
#9009=CARTESIAN_POINT('',(120.,0.,0.));
#9010=DIRECTION('',(0.,0.,-1.));
${referenceUsage(9100, 9002, 8002, 8005, 9005, 9006)}
${referenceUsage(9105, 9002, 8002, 8005, 9005, 9007)}`,
  )
}
